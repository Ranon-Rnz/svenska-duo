"""Pydantic v2 curriculum schema matching SvenskaDuo TypeScript domain types."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field, model_validator

CefrLevel = Literal["A0", "A1", "A2", "B1"]
WordGender = Literal["en", "ett"]
PartOfSpeech = Literal[
    "noun",
    "verb",
    "adjective",
    "adverb",
    "pronoun",
    "preposition",
    "conjunction",
    "numeral",
    "question",
    "phrase",
    "interjection",
    "other",
]
PathNodeKind = Literal["lesson", "review", "chest"]
PracticeNodeType = Literal["en_ett", "v2", "flashcards"]
UnitAccentColor = Literal["green", "blue", "purple", "gold"]


class LexemeInflections(BaseModel):
    definite: str | None = None
    plural: str | None = None
    definitePlural: str | None = None
    present: str | None = None
    past: str | None = None
    supine: str | None = None
    imperative: str | None = None
    neuter: str | None = None
    pluralAdj: str | None = None


class PhraseChunk(BaseModel):
    id: str = Field(min_length=1)
    sv: str = Field(min_length=1)
    en: str = Field(min_length=1)
    ru: str | None = Field(default=None, min_length=1)
    audioFile: str = Field(pattern=r"^[a-z0-9][a-z0-9\-]*\.mp3$")


class Lexeme(BaseModel):
    id: str = Field(min_length=1)
    sv: str = Field(min_length=1)
    en: str = Field(min_length=1)
    ru: str | None = Field(default=None, min_length=1)
    partOfSpeech: PartOfSpeech
    gender: WordGender | None = None
    cefr: CefrLevel
    inflections: LexemeInflections = Field(default_factory=LexemeInflections)
    ipa: str = Field(min_length=1)
    frequencyRank: int = Field(ge=1)
    unitId: str = Field(min_length=1)
    audioFile: str = Field(pattern=r"^[a-z0-9][a-z0-9\-]*\.mp3$")
    distractors: list[str] = Field(min_length=3, max_length=3)
    chunks: list[PhraseChunk] = Field(min_length=2, max_length=2)


class SoundItem(BaseModel):
    id: str = Field(min_length=1)
    unitId: str = Field(min_length=1)
    kind: Literal["letter", "sound", "length"]
    text: str = Field(min_length=1)
    audioFile: str = Field(pattern=r"^[a-z0-9][a-z0-9\-]*\.mp3$")
    en: str | None = Field(default=None, min_length=1)
    ru: str | None = Field(default=None, min_length=1)
    grapheme: str | None = None
    soundKey: Literal["sj", "tj", "j", "k-hard", "g-hard", "sk-hard"] | None = None
    vowelLength: Literal["long", "short"] | None = None
    partnerId: str | None = None
    confusables: list[str] = Field(min_length=1)

    @model_validator(mode="after")
    def validate_kind(self) -> SoundItem:
        if self.kind == "sound" and (not self.grapheme or self.grapheme not in self.text):
            raise ValueError(f"Sound item {self.id} needs a grapheme from its word")
        if self.kind == "length" and not (self.vowelLength and self.partnerId):
            raise ValueError(f"Length item {self.id} needs vowelLength and partnerId")
        if (self.grapheme or self.text) in self.confusables:
            raise ValueError(f"Sound item {self.id} lists its own answer as a distractor")
        return self


class GuidebookTip(BaseModel):
    id: str = Field(min_length=1)
    title: str = Field(min_length=1)
    titleRu: str | None = None
    summary: str = Field(min_length=1)
    summaryRu: str | None = None
    ruleBullets: list[str] = Field(min_length=1)
    ruleBulletsRu: list[str] | None = None
    examples: list[PhraseChunk] = Field(min_length=1)


class LessonNodeSpec(BaseModel):
    id: str = Field(min_length=1)
    unitId: str = Field(min_length=1)
    order: int = Field(ge=1)
    title: str = Field(min_length=1)
    subtitle: str = Field(min_length=1)
    kind: PathNodeKind
    practiceType: PracticeNodeType | None = None
    xpReward: int = Field(ge=5)
    offsetX: int
    lexemeIds: list[str] = Field(min_length=1)
    soundIds: list[str] | None = None


class CourseUnit(BaseModel):
    id: str = Field(min_length=1)
    sectionId: str = Field(min_length=1)
    order: int = Field(ge=1)
    cefr: CefrLevel
    title: str = Field(min_length=1)
    subtitle: str = Field(min_length=1)
    theme: str = Field(min_length=1)
    accentColor: UnitAccentColor
    guidebook: list[GuidebookTip] = Field(min_length=1)
    nodes: list[LessonNodeSpec] = Field(min_length=1)


class CourseSection(BaseModel):
    id: str = Field(min_length=1)
    cefr: CefrLevel
    title: str = Field(min_length=1)
    description: str = Field(min_length=1)
    units: list[CourseUnit] = Field(min_length=1)


class MinimalPair(BaseModel):
    id: str = Field(min_length=1)
    unitId: str = Field(min_length=1)
    contrastType: str = Field(min_length=1)
    tip: str = Field(min_length=1)
    tipRu: str | None = Field(default=None, min_length=1)
    wordA: str = Field(min_length=1)
    ipaA: str = Field(min_length=1)
    enA: str = Field(min_length=1)
    ruA: str | None = Field(default=None, min_length=1)
    audioA: str = Field(pattern=r"^[a-z0-9][a-z0-9\-]*\.mp3$")
    wordB: str = Field(min_length=1)
    ipaB: str = Field(min_length=1)
    enB: str = Field(min_length=1)
    ruB: str | None = Field(default=None, min_length=1)
    audioB: str = Field(pattern=r"^[a-z0-9][a-z0-9\-]*\.mp3$")


class CurriculumBundle(BaseModel):
    version: int = Field(ge=1)
    curriculumId: str = Field(min_length=1)
    sections: list[CourseSection] = Field(min_length=1)
    lexemes: list[Lexeme] = Field(min_length=1)
    minimalPairs: list[MinimalPair] = Field(default_factory=list)
    soundItems: list[SoundItem] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_integrity(self) -> CurriculumBundle:
        unit_ids: set[str] = set()
        node_ids: set[str] = set()
        for section in self.sections:
            for unit in section.units:
                if unit.sectionId != section.id:
                    raise ValueError(
                        f"Unit {unit.id} sectionId={unit.sectionId} != {section.id}"
                    )
                if unit.id in unit_ids:
                    raise ValueError(f"Duplicate unit id: {unit.id}")
                unit_ids.add(unit.id)
                for node in unit.nodes:
                    if node.unitId != unit.id:
                        raise ValueError(
                            f"Node {node.id} unitId={node.unitId} != {unit.id}"
                        )
                    if node.id in node_ids:
                        raise ValueError(f"Duplicate node id: {node.id}")
                    node_ids.add(node.id)

        lexeme_ids: set[str] = set()
        audio_text_map: dict[str, str] = {}

        def register_audio(filename: str, text: str) -> None:
            existing = audio_text_map.get(filename)
            if existing is not None and existing != text:
                raise ValueError(
                    f"Audio filename collision for {filename}: {existing!r} vs {text!r}"
                )
            audio_text_map[filename] = text

        for lex in self.lexemes:
            if lex.id in lexeme_ids:
                raise ValueError(f"Duplicate lexeme id: {lex.id}")
            lexeme_ids.add(lex.id)
            if lex.unitId not in unit_ids:
                raise ValueError(
                    f"Lexeme {lex.id} references unknown unitId={lex.unitId}"
                )
            register_audio(lex.audioFile, lex.sv)
            chunk_ids: set[str] = set()
            for chunk in lex.chunks:
                if chunk.id in chunk_ids:
                    raise ValueError(f"Duplicate chunk id {chunk.id} on {lex.id}")
                chunk_ids.add(chunk.id)
                register_audio(chunk.audioFile, chunk.sv)

        sound_ids: set[str] = set()
        for item in self.soundItems:
            if item.id in sound_ids:
                raise ValueError(f"Duplicate sound item id: {item.id}")
            sound_ids.add(item.id)
            if item.unitId not in unit_ids:
                raise ValueError(
                    f"Sound item {item.id} references unknown unitId={item.unitId}"
                )
            register_audio(item.audioFile, item.text)
        for item in self.soundItems:
            if item.partnerId and item.partnerId not in sound_ids:
                raise ValueError(
                    f"Sound item {item.id} references unknown partnerId={item.partnerId}"
                )

        for section in self.sections:
            for unit in section.units:
                for tip in unit.guidebook:
                    for ex in tip.examples:
                        register_audio(ex.audioFile, ex.sv)
                for node in unit.nodes:
                    for lid in node.lexemeIds:
                        if lid not in lexeme_ids:
                            raise ValueError(
                                f"Node {node.id} references unknown lexemeId={lid}"
                            )
                    for sid in node.soundIds or []:
                        if sid not in sound_ids:
                            raise ValueError(
                                f"Node {node.id} references unknown soundId={sid}"
                            )

        pair_ids: set[str] = set()
        for pair in self.minimalPairs:
            if pair.id in pair_ids:
                raise ValueError(f"Duplicate minimal pair id: {pair.id}")
            pair_ids.add(pair.id)
            if pair.unitId not in unit_ids:
                raise ValueError(
                    f"Minimal pair {pair.id} references unknown unitId={pair.unitId}"
                )
            register_audio(pair.audioA, pair.wordA)
            register_audio(pair.audioB, pair.wordB)

        return self


def main() -> int:
    if len(sys.argv) < 2:
        print("Usage: python schema.py <curriculum-bundle.json>")
        return 1
    target = Path(sys.argv[1])
    raw = json.loads(target.read_text(encoding="utf-8"))
    bundle = CurriculumBundle.model_validate(raw)
    unit_count = sum(len(s.units) for s in bundle.sections)
    node_count = sum(len(u.nodes) for s in bundle.sections for u in s.units)
    chunk_count = sum(len(lex.chunks) for lex in bundle.lexemes)
    guide_ex_count = sum(
        len(tip.examples)
        for s in bundle.sections
        for u in s.units
        for tip in u.guidebook
    )
    print(
        f"Valid CurriculumBundle ({bundle.curriculumId} v{bundle.version}): "
        f"{unit_count} units, {node_count} nodes, {len(bundle.lexemes)} lexemes, "
        f"{chunk_count} lexeme chunks, {guide_ex_count} guidebook examples, "
        f"{len(bundle.minimalPairs)} minimal pairs."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
