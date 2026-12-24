"""Course totals read from the curriculum files, so content changes never break the UI suites."""

from __future__ import annotations

import json
from pathlib import Path

CURRICULUM_DIR = Path(__file__).resolve().parents[2] / "src" / "data" / "curriculum"


def _load(name: str):
    return json.loads((CURRICULUM_DIR / name).read_text(encoding="utf-8"))


BUNDLES = [
    _load(f"section-{name}.json") for name in ("a0-alphabet", "a1-starter", "a1-expansion", "a2-core")
]
LEXEMES = [lexeme for bundle in BUNDLES for lexeme in bundle["lexemes"]]
TOTAL_WORDS = len(LEXEMES)
A1_WORDS = sum(lexeme["cefr"] == "A1" for lexeme in LEXEMES)
A2_WORDS = sum(lexeme["cefr"] == "A2" for lexeme in LEXEMES)
PAIRS = sum(len(bundle["minimalPairs"]) for bundle in BUNDLES)
V2_DRILL_COUNT = len(_load("v2-drills.json"))
NOUNS = sum(bool(lexeme["gender"]) for lexeme in LEXEMES)
