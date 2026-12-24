"""Batch-generate offline Swedish neural MP3 audio via Microsoft Edge TTS."""

from __future__ import annotations

import argparse
import asyncio
import json
import random
import socket
from dataclasses import dataclass
from pathlib import Path

import aiohttp
import edge_tts
from schema import CurriculumBundle

REPO_ROOT = Path(__file__).resolve().parents[2]
CURRICULUM_DIR = REPO_ROOT / "src" / "data" / "curriculum"
DEFAULT_BUNDLE_PATH = CURRICULUM_DIR / "section-a1-starter.json"
DEFAULT_OUTPUT_DIR = REPO_ROOT / "public" / "audio" / "sv"

SWEDISH_VOICES = ("sv-SE-SofieNeural", "sv-SE-MattiasNeural")
MIN_VALID_MP3_BYTES = 512


@dataclass(frozen=True)
class AudioJob:
    filename: str
    text: str
    voice: str


def is_valid_mp3(path: Path) -> bool:
    """Return True if path exists, meets minimum byte size, and starts with a valid MP3 frame/ID3 header."""
    if not path.exists() or not path.is_file():
        return False
    size = path.stat().st_size
    if size < MIN_VALID_MP3_BYTES:
        return False
    with path.open("rb") as fh:
        header = fh.read(4)
    if len(header) < 2:
        return False
    if header[:3] == b"ID3":
        return True
    return header[0] == 0xFF and (header[1] & 0xE0) == 0xE0


def collect_audio_jobs(bundle: CurriculumBundle) -> list[AudioJob]:
    """Collect deduplicated audio synthesis jobs across lexemes, chunks, guidebooks, and minimal pairs."""
    items: list[tuple[str, str]] = []
    seen_files: set[str] = set()

    def add_item(filename: str, text: str) -> None:
        if filename in seen_files:
            return
        seen_files.add(filename)
        items.append((filename, text))

    for lex in bundle.lexemes:
        add_item(lex.audioFile, lex.sv)
        for chunk in lex.chunks:
            add_item(chunk.audioFile, chunk.sv)

    for section in bundle.sections:
        for unit in section.units:
            for tip in unit.guidebook:
                for ex in tip.examples:
                    add_item(ex.audioFile, ex.sv)

    for sound in bundle.soundItems:
        add_item(sound.audioFile, sound.text)

    for pair in bundle.minimalPairs:
        add_item(pair.audioA, pair.wordA)
        add_item(pair.audioB, pair.wordB)

    return [
        AudioJob(
            filename=filename,
            text=text,
            voice=SWEDISH_VOICES[idx % len(SWEDISH_VOICES)],
        )
        for idx, (filename, text) in enumerate(items)
    ]


def collect_all_repo_audio_jobs() -> list[AudioJob]:
    """Collect deduplicated audio jobs across all active curriculum bundles, V2 drills, and word-audio-map."""
    items: list[tuple[str, str]] = []
    seen_files: set[str] = set()

    def add_item(filename: str, text: str) -> None:
        if not filename or filename in seen_files:
            return
        seen_files.add(filename)
        items.append((filename, text))

    bundle_names = [
        "section-a0-alphabet.json",
        "section-a1-starter.json",
        "section-a1-expansion.json",
        "section-a2-core.json",
    ]
    for name in bundle_names:
        path = CURRICULUM_DIR / name
        if not path.exists():
            continue
        bundle = CurriculumBundle.model_validate(json.loads(path.read_text(encoding="utf-8")))
        for job in collect_audio_jobs(bundle):
            add_item(job.filename, job.text)

    v2_path = CURRICULUM_DIR / "v2-drills.json"
    if v2_path.exists():
        v2_items = json.loads(v2_path.read_text(encoding="utf-8"))
        for drill in v2_items:
            add_item(drill["audioFile"], drill["targetSv"])

    wam_path = CURRICULUM_DIR / "word-audio-map.json"
    if wam_path.exists():
        wam = json.loads(wam_path.read_text(encoding="utf-8"))
        for word, filename in wam.items():
            add_item(filename, word)

    return [
        AudioJob(
            filename=filename,
            text=text,
            voice=SWEDISH_VOICES[idx % len(SWEDISH_VOICES)],
        )
        for idx, (filename, text) in enumerate(items)
    ]


async def synthesize_job(
    job: AudioJob,
    output_dir: Path,
    semaphore: asyncio.Semaphore,
    force: bool,
    progress_state: dict[str, int] | None = None,
    retries: int = 6,
    timeout_sec: float = 18.0,
) -> str:
    target = output_dir / job.filename
    if not force and is_valid_mp3(target):
        return "skipped"

    tmp_target = output_dir / f".tmp-{job.filename}"
    alt_voice = (
        SWEDISH_VOICES[1] if job.voice == SWEDISH_VOICES[0] else SWEDISH_VOICES[0]
    )

    async with semaphore:
        last_error: Exception | None = None
        for attempt in range(1, retries + 1):
            voice = job.voice if attempt <= 2 else alt_voice
            conn = aiohttp.TCPConnector(family=socket.AF_INET)
            try:
                await asyncio.sleep(random.uniform(0.15, 0.35))
                communicate = edge_tts.Communicate(job.text, voice, connector=conn)
                await asyncio.wait_for(communicate.save(str(tmp_target)), timeout=timeout_sec)
                if not is_valid_mp3(tmp_target):
                    raise RuntimeError(
                        f"Invalid or tiny MP3 output for {job.filename} (voice={voice})"
                    )
                tmp_target.replace(target)
                if progress_state is not None:
                    progress_state["done"] += 1
                    if progress_state["done"] % 50 == 0:
                        print(
                            f"Progress: {progress_state['done']}/{progress_state['total']} synthesized",
                            flush=True,
                        )
                return "generated"
            except Exception as exc:  # noqa: BLE001
                last_error = exc
                if tmp_target.exists():
                    tmp_target.unlink(missing_ok=True)
                if attempt < retries:
                    await asyncio.sleep(1.5 * attempt + random.uniform(0.2, 0.6))
            finally:
                await conn.close()
        print(f"FAILED {job.filename} ({job.text!r}): {last_error}", flush=True)
        return "failed"


async def run_batch(
    jobs: list[AudioJob],
    source_label: str,
    output_dir: Path,
    concurrency: int,
    force: bool,
    dry_run: bool,
    verify_only: bool,
) -> int:
    if verify_only:
        missing_or_corrupt = [
            job.filename for job in jobs if not is_valid_mp3(output_dir / job.filename)
        ]
        if missing_or_corrupt:
            print(
                f"[VERIFY FAILED] {len(missing_or_corrupt)}/{len(jobs)} MP3 files missing or invalid: "
                f"{missing_or_corrupt[:15]}"
            )
            return 1
        print(f"[VERIFY OK] All {len(jobs)} expected MP3 files in {output_dir} are valid.")
        return 0

    if dry_run:
        pending = sum(1 for job in jobs if force or not is_valid_mp3(output_dir / job.filename))
        print(
            f"[DRY RUN] {source_label}: {len(jobs)} total jobs, {pending} to synthesize -> {output_dir}"
        )
        return 0

    output_dir.mkdir(parents=True, exist_ok=True)
    semaphore = asyncio.Semaphore(max(1, min(concurrency, 4)))
    pending_count = sum(1 for job in jobs if force or not is_valid_mp3(output_dir / job.filename))
    progress_state = {"done": 0, "total": pending_count}
    print(f"Starting synthesis of {pending_count} pending MP3s (concurrency={min(concurrency, 4)}, IPv4)...", flush=True)
    results = await asyncio.gather(
        *(synthesize_job(job, output_dir, semaphore, force=force, progress_state=progress_state) for job in jobs)
    )

    generated = sum(1 for r in results if r == "generated")
    skipped = sum(1 for r in results if r == "skipped")
    failed = sum(1 for r in results if r == "failed")

    mp3_files = sorted(output_dir.glob("*.mp3"))
    total_bytes = sum(p.stat().st_size for p in mp3_files)
    total_mb = total_bytes / (1024 * 1024)

    print(
        f"Audio batch complete: generated={generated}, skipped={skipped}, failed={failed} | "
        f"total_mp3_files={len(mp3_files)}, total_size={total_mb:.2f} MB ({total_bytes:,} bytes)"
    )
    return 1 if failed > 0 else 0


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Generate offline Swedish MP3 files with edge-tts."
    )
    parser.add_argument("--input", type=Path, default=DEFAULT_BUNDLE_PATH)
    parser.add_argument("--all", action="store_true", help="Collect jobs from all A0+A1 bundles, V2 drills, and word-audio-map.")
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT_DIR)
    parser.add_argument("--concurrency", type=int, default=4)
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--verify-only", action="store_true")
    args = parser.parse_args()

    if args.all:
        jobs = collect_all_repo_audio_jobs()
        label = "all-repo-a0-a1"
    else:
        bundle = CurriculumBundle.model_validate(
            json.loads(args.input.read_text(encoding="utf-8"))
        )
        jobs = collect_audio_jobs(bundle)
        label = args.input.name

    return asyncio.run(
        run_batch(
            jobs=jobs,
            source_label=label,
            output_dir=args.output_dir,
            concurrency=args.concurrency,
            force=args.force,
            dry_run=args.dry_run,
            verify_only=args.verify_only,
        )
    )


if __name__ == "__main__":
    raise SystemExit(main())
