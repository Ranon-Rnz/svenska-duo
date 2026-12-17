"""Batch-generate offline Swedish neural MP3 audio via Microsoft Edge TTS."""

from __future__ import annotations

import argparse
import asyncio
import json
from dataclasses import dataclass
from pathlib import Path

import edge_tts
from schema import CurriculumBundle

REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_BUNDLE_PATH = REPO_ROOT / "src" / "data" / "curriculum" / "section-a1-starter.json"
DEFAULT_OUTPUT_DIR = REPO_ROOT / "public" / "audio" / "sv"

SWEDISH_VOICES = ("sv-SE-SofieNeural", "sv-SE-MattiasNeural")


@dataclass(frozen=True)
class AudioJob:
    filename: str
    text: str
    voice: str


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


async def synthesize_job(
    job: AudioJob,
    output_dir: Path,
    semaphore: asyncio.Semaphore,
    force: bool,
    retries: int = 3,
) -> str:
    target = output_dir / job.filename
    if not force and target.exists() and target.stat().st_size > 0:
        return "skipped"

    tmp_target = output_dir / f".tmp-{job.filename}"
    async with semaphore:
        last_error: Exception | None = None
        for attempt in range(1, retries + 1):
            try:
                communicate = edge_tts.Communicate(job.text, job.voice)
                await communicate.save(str(tmp_target))
                if not tmp_target.exists() or tmp_target.stat().st_size == 0:
                    raise RuntimeError(f"Empty audio output for {job.filename}")
                tmp_target.replace(target)
                return "generated"
            except Exception as exc:  # noqa: BLE001
                last_error = exc
                if tmp_target.exists():
                    tmp_target.unlink(missing_ok=True)
                if attempt < retries:
                    await asyncio.sleep(0.6 * attempt)
        print(f"FAILED {job.filename} ({job.text!r}): {last_error}")
        return "failed"


async def run_batch(
    bundle_path: Path,
    output_dir: Path,
    concurrency: int,
    force: bool,
    dry_run: bool,
) -> int:
    bundle = CurriculumBundle.model_validate(
        json.loads(bundle_path.read_text(encoding="utf-8"))
    )
    jobs = collect_audio_jobs(bundle)

    if dry_run:
        print(
            f"[DRY RUN] Collected {len(jobs)} Swedish MP3 jobs from {bundle_path.name} "
            f"-> {output_dir}"
        )
        return 0

    output_dir.mkdir(parents=True, exist_ok=True)
    semaphore = asyncio.Semaphore(max(1, concurrency))
    results = await asyncio.gather(
        *(synthesize_job(job, output_dir, semaphore, force=force) for job in jobs)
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
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT_DIR)
    parser.add_argument("--concurrency", type=int, default=6)
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    return asyncio.run(
        run_batch(
            bundle_path=args.input,
            output_dir=args.output_dir,
            concurrency=args.concurrency,
            force=args.force,
            dry_run=args.dry_run,
        )
    )


if __name__ == "__main__":
    raise SystemExit(main())
