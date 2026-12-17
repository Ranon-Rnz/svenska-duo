"""Expand SvenskaDuo curriculum bundles using Gemini Structured Outputs & Kelly-listan."""

from __future__ import annotations

import argparse
import csv
import io
import json
import os
import re
import unicodedata
from pathlib import Path
from typing import Literal

import requests
from dotenv import load_dotenv
from pydantic import BaseModel, Field
from schema import (
    CefrLevel,
    CourseSection,
    CourseUnit,
    CurriculumBundle,
    GuidebookTip,
    LessonNodeSpec,
    Lexeme,
    LexemeInflections,
    PartOfSpeech,
    PhraseChunk,
    UnitAccentColor,
    WordGender,
)

DEFAULT_BUNDLE_PATH = (
    Path(__file__).resolve().parents[2]
    / "src"
    / "data"
    / "curriculum"
    / "section-a1-starter.json"
)
CACHE_DIR = Path(__file__).resolve().parent / ".cache"
KELLY_CACHE_PATH = CACHE_DIR / "kelly_swedish_cefr.json"

# Språkbanken Text open Swedish Kelly-listan CSV export (CC-BY 4.0)
KELLY_REMOTE_URL = (
    "https://spraakbanken.gu.se/kelly/kelly-swe.csv"
)

# Offline fallback core Kelly-ranked Swedish seeds per CEFR level
OFFLINE_KELLY_FALLBACK: dict[str, list[dict[str, str | int]]] = {
    "A1": [
        {"sv": "och", "cefr": "A1", "rank": 1},
        {"sv": "att", "cefr": "A1", "rank": 2},
        {"sv": "i", "cefr": "A1", "rank": 3},
        {"sv": "en", "cefr": "A1", "rank": 4},
        {"sv": "jag", "cefr": "A1", "rank": 5},
        {"sv": "vara", "cefr": "A1", "rank": 6},
        {"sv": "ha", "cefr": "A1", "rank": 8},
        {"sv": "inte", "cefr": "A1", "rank": 10},
        {"sv": "hej", "cefr": "A1", "rank": 42},
        {"sv": "tack", "cefr": "A1", "rank": 58},
    ],
    "A2": [
        {"sv": "berätta", "cefr": "A2", "rank": 210},
        {"sv": "resa", "cefr": "A2", "rank": 245},
        {"sv": "tåg", "cefr": "A2", "rank": 270},
        {"sv": "väder", "cefr": "A2", "rank": 310},
        {"sv": "läkare", "cefr": "A2", "rank": 345},
        {"sv": "apotek", "cefr": "A2", "rank": 410},
        {"sv": "kläder", "cefr": "A2", "rank": 430},
        {"sv": "pengar", "cefr": "A2", "rank": 455},
    ],
    "B1": [
        {"sv": "erfarenhet", "cefr": "B1", "rank": 780},
        {"sv": "samhälle", "cefr": "B1", "rank": 820},
        {"sv": "miljö", "cefr": "B1", "rank": 860},
        {"sv": "utveckling", "cefr": "B1", "rank": 910},
        {"sv": "åsikt", "cefr": "B1", "rank": 950},
        {"sv": "möjlighet", "cefr": "B1", "rank": 990},
    ],
}


class GeneratedChunkDraft(BaseModel):
    sv: str = Field(min_length=1)
    en: str = Field(min_length=1)


class GeneratedLexemeDraft(BaseModel):
    sv: str = Field(min_length=1)
    en: str = Field(min_length=1)
    partOfSpeech: PartOfSpeech
    gender: WordGender | None = None
    inflections: LexemeInflections = Field(default_factory=LexemeInflections)
    ipa: str = Field(min_length=1)
    frequencyRank: int = Field(ge=1)
    distractors: list[str] = Field(min_length=3, max_length=3)
    chunks: list[GeneratedChunkDraft] = Field(min_length=2, max_length=2)


class GeneratedGuidebookTipDraft(BaseModel):
    title: str = Field(min_length=1)
    summary: str = Field(min_length=1)
    ruleBullets: list[str] = Field(min_length=2)
    examples: list[GeneratedChunkDraft] = Field(min_length=2)


class UnitGenerationBatch(BaseModel):
    unitTitle: str
    unitSubtitle: str
    theme: str
    accentColor: UnitAccentColor
    guidebook: list[GeneratedGuidebookTipDraft] = Field(min_length=2)
    lexemes: list[GeneratedLexemeDraft] = Field(min_length=1)


def slugify_sv(text: str) -> str:
    """Create a deterministic lowercase ASCII slug from Swedish text."""
    replaced = (
        text.lower()
        .replace("å", "a")
        .replace("ä", "a")
        .replace("ö", "o")
        .replace("é", "e")
        .replace("ü", "u")
    )
    normalized = unicodedata.normalize("NFKD", replaced)
    ascii_only = normalized.encode("ascii", "ignore").decode("ascii")
    slug = re.sub(r"[^a-z0-9]+", "-", ascii_only).strip("-")
    return slug or "item"


def normalize_lemma(text: str) -> str:
    """Strip leading Swedish articles/infinitive marker for duplicate detection."""
    cleaned = text.strip().lower()
    for prefix in ("en ", "ett ", "att "):
        if cleaned.startswith(prefix):
            return cleaned[len(prefix) :].strip()
    return cleaned


def load_kelly_reference(level: CefrLevel) -> list[dict[str, str | int]]:
    """Load Kelly-listan CEFR frequency candidates from cache, web, or fallback."""
    if KELLY_CACHE_PATH.exists():
        try:
            cached = json.loads(KELLY_CACHE_PATH.read_text(encoding="utf-8"))
            if isinstance(cached, list) and cached:
                return [entry for entry in cached if entry.get("cefr") == level]
        except (OSError, json.JSONDecodeError):
            pass

    try:
        response = requests.get(KELLY_REMOTE_URL, timeout=10)
        if response.ok and response.text:
            reader = csv.DictReader(io.StringIO(response.text))
            parsed: list[dict[str, str | int]] = []
            for idx, row in enumerate(reader, start=1):
                word = (row.get("Swedish") or row.get("lemma") or row.get("word") or "").strip()
                cefr = (row.get("CEFR") or row.get("cefr") or "").strip().upper()
                if word and cefr in ("A1", "A2", "B1", "B2", "C1", "C2"):
                    parsed.append({"sv": word, "cefr": cefr, "rank": idx})
            if parsed:
                CACHE_DIR.mkdir(parents=True, exist_ok=True)
                KELLY_CACHE_PATH.write_text(
                    json.dumps(parsed, ensure_ascii=False, indent=2),
                    encoding="utf-8",
                )
                return [entry for entry in parsed if entry.get("cefr") == level]
    except requests.RequestException:
        pass

    return OFFLINE_KELLY_FALLBACK.get(level, [])


def resolve_unit_id(level: CefrLevel, unit_arg: str) -> str:
    if unit_arg.startswith("sec"):
        return unit_arg
    section_num = {"A1": 1, "A2": 2, "B1": 3}[level]
    unit_num = int(unit_arg)
    return f"sec{section_num}-unit{unit_num}"


def materialize_batch(
    batch: UnitGenerationBatch,
    bundle: CurriculumBundle,
    level: CefrLevel,
    unit_id: str,
) -> CurriculumBundle:
    working_bundle = bundle.model_copy(deep=True)
    existing_lemmas = {normalize_lemma(lex.sv) for lex in working_bundle.lexemes}
    existing_ids = {lex.id for lex in working_bundle.lexemes}
    existing_audio: set[str] = set()
    for lex in working_bundle.lexemes:
        existing_audio.add(lex.audioFile)
        for chunk in lex.chunks:
            existing_audio.add(chunk.audioFile)
    for sec in working_bundle.sections:
        for unit in sec.units:
            for tip in unit.guidebook:
                for ex in tip.examples:
                    existing_audio.add(ex.audioFile)
    for pair in working_bundle.minimalPairs:
        existing_audio.add(pair.audioA)
        existing_audio.add(pair.audioB)

    new_lexemes: list[Lexeme] = []
    for draft in batch.lexemes:
        norm = normalize_lemma(draft.sv)
        if norm in existing_lemmas:
            continue
        base_slug = slugify_sv(norm)
        lex_id = f"sv-{base_slug}"
        suffix = 2
        while lex_id in existing_ids or f"{lex_id}.mp3" in existing_audio:
            lex_id = f"sv-{base_slug}-{suffix}"
            suffix += 1
        audio_file = f"{lex_id}.mp3"

        existing_lemmas.add(norm)
        existing_ids.add(lex_id)
        existing_audio.add(audio_file)
        existing_audio.add(f"{lex_id}-c1.mp3")
        existing_audio.add(f"{lex_id}-c2.mp3")

        chunks = [
            PhraseChunk(
                id=f"{lex_id}-c{idx + 1}",
                sv=chunk.sv.strip(),
                en=chunk.en.strip(),
                audioFile=f"{lex_id}-c{idx + 1}.mp3",
            )
            for idx, chunk in enumerate(draft.chunks)
        ]

        new_lexemes.append(
            Lexeme(
                id=lex_id,
                sv=draft.sv.strip(),
                en=draft.en.strip(),
                partOfSpeech=draft.partOfSpeech,
                gender=draft.gender,
                cefr=level,
                inflections=draft.inflections,
                ipa=draft.ipa.strip(),
                frequencyRank=draft.frequencyRank,
                unitId=unit_id,
                audioFile=audio_file,
                distractors=[d.strip() for d in draft.distractors],
                chunks=chunks,
            )
        )

    section_id = f"sec-{level.lower()}"
    target_section = next(
        (s for s in working_bundle.sections if s.cefr == level),
        None,
    )
    resolved_section_id = target_section.id if target_section else section_id

    guidebook = [
        GuidebookTip(
            id=f"{unit_id}-gb-{idx + 1}",
            title=tip.title.strip(),
            summary=tip.summary.strip(),
            ruleBullets=[b.strip() for b in tip.ruleBullets],
            examples=[
                PhraseChunk(
                    id=f"{unit_id}-gb-{idx + 1}-ex{ex_idx + 1}",
                    sv=ex.sv.strip(),
                    en=ex.en.strip(),
                    audioFile=f"{unit_id}-gb-{idx + 1}-ex{ex_idx + 1}.mp3",
                )
                for ex_idx, ex in enumerate(tip.examples)
            ],
        )
        for idx, tip in enumerate(batch.guidebook)
    ]

    unit_lexeme_ids = [
        lex.id for lex in working_bundle.lexemes if lex.unitId == unit_id
    ] + [lex.id for lex in new_lexemes]
    offsets = [0, -46, -54, 16, 48, 0]
    nodes: list[LessonNodeSpec] = []
    chunk_size = max(1, (len(unit_lexeme_ids) + 3) // 4)
    for node_idx in range(1, 7):
        kind: Literal["lesson", "review", "chest"]
        if node_idx <= 4:
            slice_ids = unit_lexeme_ids[(node_idx - 1) * chunk_size : node_idx * chunk_size]
            if not slice_ids:
                slice_ids = unit_lexeme_ids[:4]
            kind = "lesson"
            xp = 15 if node_idx <= 2 else 20
        elif node_idx == 5:
            slice_ids = unit_lexeme_ids[: min(8, len(unit_lexeme_ids))]
            kind = "review"
            xp = 25
        else:
            slice_ids = unit_lexeme_ids
            kind = "chest"
            xp = 50

        nodes.append(
            LessonNodeSpec(
                id=f"{unit_id}-node{node_idx}",
                unitId=unit_id,
                order=node_idx,
                title=f"{batch.unitTitle} · Part {node_idx}"
                if node_idx <= 4
                else (f"{batch.unitTitle} Review" if node_idx == 5 else f"{batch.unitTitle} Chest"),
                subtitle=batch.unitSubtitle,
                kind=kind,
                xpReward=xp,
                offsetX=offsets[node_idx - 1],
                lexemeIds=slice_ids,
            )
        )

    existing_unit = (
        next((u for u in target_section.units if u.id == unit_id), None)
        if target_section
        else None
    )
    if existing_unit is None:
        new_unit = CourseUnit(
            id=unit_id,
            sectionId=resolved_section_id,
            order=(len(target_section.units) + 1) if target_section else 1,
            cefr=level,
            title=batch.unitTitle,
            subtitle=batch.unitSubtitle,
            theme=batch.theme,
            accentColor=batch.accentColor,
            guidebook=guidebook,
            nodes=nodes,
        )
        if target_section is None:
            working_bundle.sections.append(
                CourseSection(
                    id=resolved_section_id,
                    cefr=level,
                    title=f"Section {level}: Swedish Core",
                    description=f"High-frequency Swedish {level} curriculum.",
                    units=[new_unit],
                )
            )
        else:
            target_section.units.append(new_unit)
    elif new_lexemes:
        # Attach newly added lexemes to the existing unit's lesson and chest nodes.
        lesson_nodes = [n for n in existing_unit.nodes if n.kind == "lesson"]
        for idx, new_lex in enumerate(new_lexemes):
            if lesson_nodes:
                target_node = lesson_nodes[idx % len(lesson_nodes)]
                if new_lex.id not in target_node.lexemeIds:
                    target_node.lexemeIds.append(new_lex.id)
        for node in existing_unit.nodes:
            if node.kind == "chest":
                for new_lex in new_lexemes:
                    if new_lex.id not in node.lexemeIds:
                        node.lexemeIds.append(new_lex.id)

    merged = CurriculumBundle(
        version=working_bundle.version,
        curriculumId=working_bundle.curriculumId,
        sections=working_bundle.sections,
        lexemes=[*working_bundle.lexemes, *new_lexemes],
        minimalPairs=working_bundle.minimalPairs,
    )
    return CurriculumBundle.model_validate(merged.model_dump())


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Expand SvenskaDuo Swedish curriculum via Gemini + Kelly-listan."
    )
    parser.add_argument("--level", choices=["A1", "A2", "B1"], default="A2")
    parser.add_argument("--unit", default="1", help="Unit number or id (e.g. 5 or sec2-unit1)")
    parser.add_argument("--count", type=int, default=25, help="Target lexeme count")
    parser.add_argument("--input", type=Path, default=DEFAULT_BUNDLE_PATH)
    parser.add_argument("--output", type=Path, default=DEFAULT_BUNDLE_PATH)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    load_dotenv()
    bundle = CurriculumBundle.model_validate(
        json.loads(args.input.read_text(encoding="utf-8"))
    )
    unit_id = resolve_unit_id(args.level, args.unit)
    kelly_candidates = load_kelly_reference(args.level)
    existing_words = sorted(lex.sv for lex in bundle.lexemes)

    prompt = (
        f"Generate {args.count} high-frequency, 100% linguistically accurate Swedish {args.level} "
        f"lexemes for unit {unit_id}. Include en/ett articles on singular nouns, 'att ' on infinitive verbs, "
        f"complete inflections, IPA transcriptions, 3 plausible Swedish/English distractors, and 2 natural "
        f"phrase chunks per lexeme plus 2 grammar guidebook tips.\n\n"
        f"Kelly-listan candidates for {args.level}: {json.dumps(kelly_candidates[:40], ensure_ascii=False)}\n"
        f"Do NOT duplicate existing lexemes: {json.dumps(existing_words, ensure_ascii=False)}"
    )

    if args.dry_run:
        print(
            f"[DRY RUN] Would generate {args.count} {args.level} lexemes for {unit_id} "
            f"(existing={len(existing_words)}, kelly_candidates={len(kelly_candidates)})."
        )
        return 0

    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise SystemExit(
            "GEMINI_API_KEY is not set in environment or .env. "
            "Set GEMINI_API_KEY or pass --dry-run."
        )

    from google import genai
    from google.genai import types

    client = genai.Client(api_key=api_key)
    response = client.models.generate_content(
        model="gemini-2.5-flash",
        contents=prompt,
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=UnitGenerationBatch,
            temperature=0.3,
        ),
    )
    raw_batch = (
        response.parsed
        if response.parsed is not None
        else json.loads(response.text or "{}")
    )
    batch = UnitGenerationBatch.model_validate(raw_batch)
    updated = materialize_batch(batch, bundle, args.level, unit_id)
    args.output.write_text(
        json.dumps(updated.model_dump(), ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(
        f"Updated {args.output}: total lexemes={len(updated.lexemes)} "
        f"(+{len(updated.lexemes) - len(bundle.lexemes)} new)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
