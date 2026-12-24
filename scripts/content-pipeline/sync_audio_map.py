"""Sync word-audio-map.json and pending-audio.json with the curriculum.

Every Swedish tile and answer option must play its own recording: never the recording
of a form with an article, and never a similarly spelled word (år / är, har / här).
Run after any change to Swedish text, then run generate_audio.py.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
CURRICULUM_DIR = REPO_ROOT / "src" / "data" / "curriculum"
AUDIO_DIR = REPO_ROOT / "public" / "audio" / "sv"
MAP_PATH = CURRICULUM_DIR / "word-audio-map.json"
PENDING_PATH = Path(__file__).resolve().parent / "pending-audio.json"

BUNDLE_NAMES = (
    "section-a0-alphabet.json",
    "section-a1-starter.json",
    "section-a1-expansion.json",
    "section-a2-core.json",
)
EDGE_PUNCTUATION = ".,!?;:\"'()—–-"
TRANSLITERATION = {"å": "ao", "ä": "ae", "ö": "oe", "é": "ee", "ü": "ue"}


def normalize_word(word: str) -> str:
    """Mirror normalizeSwedishAudioKey() from src/core/audio/wordAudioMap.ts."""
    return word.strip().strip(EDGE_PUNCTUATION).lower()


def audio_slug(word: str) -> str:
    """Collision-safe ASCII name: år -> aor, är -> aer, har -> har, här -> haer."""
    text = "".join(TRANSLITERATION.get(ch, ch) for ch in word.lower())
    return re.sub(r"[^a-z0-9]+", "-", text).strip("-")


def load_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path: Path, data: object) -> None:
    path.write_text(
        json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n"
    )


def collect_required_words(bundles: list[dict], drills: list[dict]) -> list[str]:
    """Every word or option that can appear on a Swedish tile, in curriculum order."""
    words: dict[str, None] = {}
    for bundle in bundles:
        for lex in bundle["lexemes"]:
            for distractor in lex["distractors"]:
                words[normalize_word(distractor)] = None
            for chunk in lex["chunks"]:
                for token in chunk["sv"].split():
                    words[normalize_word(token)] = None
            # The En / Ett sprint plays nouns without their article.
            if lex.get("gender"):
                words[normalize_word(re.sub(r"^(en|ett)\s+", "", lex["sv"]))] = None
    for drill in drills:
        for token in drill["targetTokens"]:
            words[normalize_word(token)] = None
    words.pop("", None)
    return list(words)


def build_word_map(bundles: list[dict], drills: list[dict], current: dict[str, str]) -> dict[str, str]:
    recorded = set()
    sound_files: dict[str, str] = {}
    for bundle in bundles:
        for lex in bundle["lexemes"]:
            recorded.add(normalize_word(lex["sv"]))
        for pair in bundle.get("minimalPairs", []):
            recorded.add(normalize_word(pair["wordA"]))
            recorded.add(normalize_word(pair["wordB"]))
        for sound in bundle.get("soundItems", []):
            if sound["kind"] != "letter":
                sound_files[normalize_word(sound["text"])] = sound["audioFile"]

    result: dict[str, str] = {}
    for word in collect_required_words(bundles, drills):
        if word in current:
            result[word] = current[word]
        elif word not in recorded:
            result[word] = sound_files.get(word, f"tok-{audio_slug(word)}.mp3")

    owners: dict[str, str] = {}
    for word, filename in result.items():
        other = owners.setdefault(filename, word)
        if other != word:
            raise ValueError(f"Audio name collision: {filename} for {other!r} and {word!r}")
    return result


def main() -> int:
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    bundles = [load_json(CURRICULUM_DIR / name) for name in BUNDLE_NAMES]
    drills = load_json(CURRICULUM_DIR / "v2-drills.json")
    current = load_json(MAP_PATH)
    word_map = build_word_map(bundles, drills, current)
    write_json(MAP_PATH, word_map)

    from generate_audio import collect_all_repo_audio_jobs

    jobs = collect_all_repo_audio_jobs()
    pending = sorted(j.filename for j in jobs if not (AUDIO_DIR / j.filename).exists())
    write_json(PENDING_PATH, pending)
    print(
        f"word-audio-map: {len(word_map)} words "
        f"(+{len(word_map.keys() - current.keys())} / -{len(current.keys() - word_map.keys())}); "
        f"recordings: {len(jobs)} total, {len(pending)} pending"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
