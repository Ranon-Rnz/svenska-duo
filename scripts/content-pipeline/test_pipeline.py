"""Tests for curriculum schema, deduplication, and audio job collection."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))

from generate_audio import collect_audio_jobs
from generate_curriculum import (
    GeneratedChunkDraft,
    GeneratedGuidebookTipDraft,
    GeneratedLexemeDraft,
    UnitGenerationBatch,
    materialize_batch,
    normalize_lemma,
    slugify_sv,
)
from pydantic import ValidationError
from schema import CurriculumBundle, LexemeInflections

STARTER_PATH = (
    Path(__file__).resolve().parents[2]
    / "src"
    / "data"
    / "curriculum"
    / "section-a1-starter.json"
)


def test_starter_bundle_validates_and_audio_jobs_cover_all_assets() -> None:
    raw = json.loads(STARTER_PATH.read_text(encoding="utf-8"))
    bundle = CurriculumBundle.model_validate(raw)
    jobs = collect_audio_jobs(bundle)

    examples = [
        ex
        for section in bundle.sections
        for unit in section.units
        for tip in unit.guidebook
        for ex in tip.examples
    ]
    expected = {lex.audioFile for lex in bundle.lexemes}
    expected |= {chunk.audioFile for lex in bundle.lexemes for chunk in lex.chunks}
    expected |= {ex.audioFile for ex in examples}
    expected |= {name for pair in bundle.minimalPairs for name in (pair.audioA, pair.audioB)}
    assert {job.filename for job in jobs} == expected
    assert len(jobs) == len(expected)
    assert any(j.voice == "sv-SE-SofieNeural" for j in jobs)
    assert any(j.voice == "sv-SE-MattiasNeural" for j in jobs)


def test_slugify_handles_swedish_diacritics() -> None:
    assert slugify_sv("smörgås") == "smorgas"
    assert slugify_sv("äpple") == "apple"
    assert slugify_sv("år") == "ar"
    assert normalize_lemma("att äta") == "äta"
    assert normalize_lemma("ett hus") == "hus"


def test_materialize_batch_deduplicates_existing_lemmas() -> None:
    raw = json.loads(STARTER_PATH.read_text(encoding="utf-8"))
    bundle = CurriculumBundle.model_validate(raw)

    batch = UnitGenerationBatch(
        unitTitle="Travel & City",
        unitSubtitle="Tickets & directions",
        theme="travel-a2",
        accentColor="blue",
        guidebook=[
            GeneratedGuidebookTipDraft(
                title="Travel Verbs",
                summary="Use att åka for vehicles.",
                ruleBullets=["att åka = to travel by vehicle", "att gå = to walk"],
                examples=[
                    GeneratedChunkDraft(sv="Vi åker tåg.", en="We travel by train."),
                    GeneratedChunkDraft(sv="Hon går hem.", en="She walks home."),
                ],
            ),
            GeneratedGuidebookTipDraft(
                title="Prepositions",
                summary="Common place prepositions.",
                ruleBullets=["på stationen", "till Stockholm"],
                examples=[
                    GeneratedChunkDraft(sv="Tåget är på stationen.", en="The train is at the station."),
                    GeneratedChunkDraft(sv="Vi reser till Malmö.", en="We travel to Malmö."),
                ],
            ),
        ],
        lexemes=[
            # Duplicate existing word ("en hund") should be skipped
            GeneratedLexemeDraft(
                sv="en hund",
                en="a dog",
                partOfSpeech="noun",
                gender="en",
                inflections=LexemeInflections(definite="hunden"),
                ipa="/hɵnd/",
                frequencyRank=84,
                distractors=["en katt", "ett hus", "en fågel"],
                chunks=[
                    GeneratedChunkDraft(sv="Hunden sover.", en="The dog sleeps."),
                    GeneratedChunkDraft(sv="En stor hund.", en="A big dog."),
                ],
            ),
            # New word ("ett tåg") should be added cleanly
            GeneratedLexemeDraft(
                sv="ett tåg",
                en="a train",
                partOfSpeech="noun",
                gender="ett",
                inflections=LexemeInflections(definite="tåget", plural="tåg"),
                ipa="/toːɡ/",
                frequencyRank=270,
                distractors=["en buss", "en bil", "ett flyg"],
                chunks=[
                    GeneratedChunkDraft(sv="Tåget kommer nu.", en="The train is arriving now."),
                    GeneratedChunkDraft(sv="Vi tar tåget.", en="We are taking the train."),
                ],
            ),
        ],
    )

    updated = materialize_batch(batch, bundle, "A2", "sec2-unit1")
    assert len(updated.lexemes) == len(bundle.lexemes) + 1
    assert any(lex.id == "sv-tag" for lex in updated.lexemes)


def test_schema_rejects_audio_collision() -> None:
    raw = json.loads(STARTER_PATH.read_text(encoding="utf-8"))
    raw["lexemes"][1]["audioFile"] = raw["lexemes"][0]["audioFile"]
    with pytest.raises(ValidationError, match="Audio filename collision"):
        CurriculumBundle.model_validate(raw)


def test_materialize_batch_attaches_new_lexemes_to_existing_unit() -> None:
    raw = json.loads(STARTER_PATH.read_text(encoding="utf-8"))
    bundle = CurriculumBundle.model_validate(raw)

    batch = UnitGenerationBatch(
        unitTitle="Basics, Greetings & Pronouns",
        unitSubtitle="Extra vocabulary",
        theme="greetings-pronouns",
        accentColor="green",
        guidebook=[
            GeneratedGuidebookTipDraft(
                title="Extra Tip 1",
                summary="Extra summary 1.",
                ruleBullets=["Bullet A", "Bullet B"],
                examples=[
                    GeneratedChunkDraft(sv="God dag!", en="Good day!"),
                    GeneratedChunkDraft(sv="Trevligt att träffas!", en="Nice to meet you!"),
                ],
            ),
            GeneratedGuidebookTipDraft(
                title="Extra Tip 2",
                summary="Extra summary 2.",
                ruleBullets=["Bullet C", "Bullet D"],
                examples=[
                    GeneratedChunkDraft(sv="Hur går det?", en="How is it going?"),
                    GeneratedChunkDraft(sv="Det går bra.", en="It is going well."),
                ],
            ),
        ],
        lexemes=[
            GeneratedLexemeDraft(
                sv="ett bord",
                en="a table",
                partOfSpeech="noun",
                gender="ett",
                inflections=LexemeInflections(definite="bordet", plural="bord"),
                ipa="/buːɖ/",
                frequencyRank=140,
                distractors=["en stol", "ett hus", "en bok"],
                chunks=[
                    GeneratedChunkDraft(sv="Boken ligger på bordet.", en="The book is on the table."),
                    GeneratedChunkDraft(sv="Ett stort bord.", en="A big table."),
                ],
            ),
        ],
    )

    updated = materialize_batch(batch, bundle, "A1", "sec1-unit1")
    unit1 = next(u for u in updated.sections[0].units if u.id == "sec1-unit1")
    attached_ids = {lid for n in unit1.nodes for lid in n.lexemeIds}
    assert "sv-bord" in attached_ids
    chest = next(n for n in unit1.nodes if n.kind == "chest")
    assert "sv-bord" in chest.lexemeIds
