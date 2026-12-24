"""Generate offline Swedish MP3 audio via Microsoft Edge TTS and keep the library compact.

Every file is built in a temporary folder, checked, and only then moved into the library,
so the run can be stopped at any moment and continued with the same command.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import random
import re
import shutil
import socket
import sys
import zlib
from collections.abc import Iterable
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass
from pathlib import Path

import aiohttp
import edge_tts
from audio_codec import encode_compact, read_mp3_info
from schema import CurriculumBundle

REPO_ROOT = Path(__file__).resolve().parents[2]
CURRICULUM_DIR = REPO_ROOT / "src" / "data" / "curriculum"
DEFAULT_BUNDLE_PATH = CURRICULUM_DIR / "section-a1-starter.json"
DEFAULT_OUTPUT_DIR = REPO_ROOT / "public" / "audio" / "sv"
PENDING_PATH = Path(__file__).resolve().parent / "pending-audio.json"
TEMP_DIR = Path(__file__).resolve().parent / ".audio-tmp"

SWEDISH_VOICES = ("sv-SE-SofieNeural", "sv-SE-MattiasNeural")
MAX_CONCURRENCY = 4
# This many failures in a row means the network or the service is down.
MAX_FAILURES_IN_A_ROW = 12


@dataclass(frozen=True)
class AudioJob:
    filename: str
    text: str
    voice: str


def is_valid_mp3(path: Path) -> bool:
    return read_mp3_info(path) is not None


def voice_for(filename: str) -> str:
    """The voice depends only on the name, so new content never changes old voices."""
    return SWEDISH_VOICES[zlib.crc32(filename.encode("utf-8")) % len(SWEDISH_VOICES)]


def build_jobs(items: Iterable[tuple[str, str]]) -> list[AudioJob]:
    """One job per file. Two different texts under one name (år / är) are an error."""

    def spoken(text: str) -> str:
        return re.sub(r"[^\w]+", " ", text.lower()).strip()

    jobs: dict[str, AudioJob] = {}
    for filename, text in items:
        # Windows and Android archives may ignore case, so compare names without it.
        existing = jobs.setdefault(
            filename.lower(), AudioJob(filename=filename, text=text, voice=voice_for(filename))
        )
        if existing.filename != filename or spoken(existing.text) != spoken(text):
            raise ValueError(
                f"Audio name collision: {existing.filename} = {existing.text!r}, "
                f"{filename} = {text!r}"
            )
    return list(jobs.values())


def collect_audio_jobs(bundle: CurriculumBundle) -> list[AudioJob]:
    """Collect deduplicated audio synthesis jobs across lexemes, chunks, guidebooks, and minimal pairs."""
    items: list[tuple[str, str]] = []

    def add_item(filename: str, text: str) -> None:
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

    return build_jobs(items)


def collect_all_repo_audio_jobs() -> list[AudioJob]:
    """Collect deduplicated audio jobs across all active curriculum bundles, V2 drills, and word-audio-map."""
    items: list[tuple[str, str]] = []

    def add_item(filename: str, text: str) -> None:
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

    return build_jobs(items)


class ServiceUnavailable(RuntimeError):
    """Too many failures in a row: stop early instead of retrying thousands of files."""


@dataclass
class Progress:
    total: int
    label: str
    done: int = 0
    failed_in_a_row: int = 0

    def step(self) -> None:
        self.done += 1
        if self.done % 50 == 0 or self.done == self.total:
            print(f"{self.label}: {self.done}/{self.total}", flush=True)


async def synthesize_job(
    job: AudioJob,
    output_dir: Path,
    semaphore: asyncio.Semaphore,
    progress: Progress,
    retries: int = 6,
    timeout_sec: float = 18.0,
) -> bool:
    raw = TEMP_DIR / f"raw-{job.filename}"
    compact = TEMP_DIR / job.filename
    alt_voice = SWEDISH_VOICES[1] if job.voice == SWEDISH_VOICES[0] else SWEDISH_VOICES[0]

    async with semaphore:
        last_error: Exception | None = None
        for attempt in range(1, retries + 1):
            if progress.failed_in_a_row >= MAX_FAILURES_IN_A_ROW:
                raise ServiceUnavailable
            voice = job.voice if attempt <= 2 else alt_voice
            conn = aiohttp.TCPConnector(family=socket.AF_INET)
            try:
                await asyncio.sleep(random.uniform(0.15, 0.35))
                communicate = edge_tts.Communicate(job.text, voice, connector=conn)
                await asyncio.wait_for(communicate.save(str(raw)), timeout=timeout_sec)
                await asyncio.to_thread(encode_compact, raw, compact)
                compact.replace(output_dir / job.filename)
                progress.failed_in_a_row = 0
                progress.step()
                return True
            except Exception as exc:  # noqa: BLE001
                last_error = exc
                if attempt < retries:
                    await asyncio.sleep(1.5 * attempt + random.uniform(0.2, 0.6))
            finally:
                raw.unlink(missing_ok=True)
                compact.unlink(missing_ok=True)
                await conn.close()
        progress.failed_in_a_row += 1
        print(f"FAILED {job.filename} ({job.text!r}): {last_error!r}", flush=True)
        return False


async def synthesize_all(jobs: list[AudioJob], output_dir: Path, concurrency: int) -> int:
    """Return the number of files that could not be generated."""
    semaphore = asyncio.Semaphore(max(1, min(concurrency, MAX_CONCURRENCY)))
    progress = Progress(total=len(jobs), label="Generated")
    results = await asyncio.gather(
        *(synthesize_job(job, output_dir, semaphore, progress) for job in jobs),
        return_exceptions=True,
    )
    unexpected = [
        r for r in results if isinstance(r, BaseException) and not isinstance(r, ServiceUnavailable)
    ]
    if unexpected:
        raise unexpected[0]
    if any(isinstance(r, ServiceUnavailable) for r in results):
        print("Speech service is not answering. Check the internet and run the same command again.")
    return sum(1 for r in results if r is not True)


def reencode_library(paths: list[Path]) -> int:
    """Convert files in place. A file is replaced only after its new copy passed the check."""

    def convert(path: Path) -> None:
        compact = TEMP_DIR / path.name
        try:
            encode_compact(path, compact)
            compact.replace(path)
        finally:
            compact.unlink(missing_ok=True)

    progress = Progress(total=len(paths), label="Re-encoded")
    failed = 0
    with ThreadPoolExecutor(max_workers=MAX_CONCURRENCY) as pool:
        futures = {pool.submit(convert, path): path for path in paths}
        try:
            for future in as_completed(futures):
                try:
                    future.result()
                    progress.step()
                except Exception as exc:  # noqa: BLE001
                    failed += 1
                    print(f"FAILED {futures[future].name}, the old file is kept: {exc}", flush=True)
        except KeyboardInterrupt:
            pool.shutdown(cancel_futures=True)
            raise
    return failed


def report_library(jobs: list[AudioJob], output_dir: Path) -> bool:
    """Print the state of the library. True when every file is present, valid and compact."""
    infos = {job.filename: read_mp3_info(output_dir / job.filename) for job in jobs}
    broken = [name for name, info in infos.items() if info is None]
    heavy = [name for name, info in infos.items() if info is not None and not info.is_compact]
    size = sum(p.stat().st_size for p in output_dir.glob("*.mp3"))
    print(
        f"Library: {len(jobs)} files expected, {len(broken)} missing or damaged, "
        f"{len(heavy)} not compact yet, folder size {size / 1024 / 1024:.2f} MB"
    )
    if broken:
        print(f"Missing or damaged: {broken[:15]}")
    return not broken and not heavy


def prune(jobs: list[AudioJob], output_dir: Path, confirmed: bool) -> int:
    expected = {job.filename for job in jobs}
    unused = sorted(p for p in output_dir.glob("*.mp3") if p.name not in expected)
    size = sum(p.stat().st_size for p in unused)
    for path in unused:
        print(path.name)
    print(f"{len(unused)} files are not used by the course ({size / 1024:.0f} KB).")
    if not confirmed:
        print("Nothing was deleted. Add --yes to delete them.")
        return 0
    for path in unused:
        path.unlink()
    print(f"Deleted {len(unused)} files.")
    return 0


def write_pending(jobs: list[AudioJob], output_dir: Path) -> None:
    """Tests accept a missing recording only while it is on this list."""
    pending = sorted(j.filename for j in jobs if not (output_dir / j.filename).exists())
    PENDING_PATH.write_text(json.dumps(pending, indent=2) + "\n", encoding="utf-8", newline="\n")


def main() -> int:
    # Swedish letters must not crash the run when output goes to a file or an old console.
    sys.stdout.reconfigure(errors="replace")

    parser = argparse.ArgumentParser(
        description="Generate offline Swedish MP3 files with edge-tts."
    )
    parser.add_argument("--input", type=Path, default=DEFAULT_BUNDLE_PATH)
    parser.add_argument("--all", action="store_true", help="Use the whole course: all bundles, V2 drills and word-audio-map.")
    parser.add_argument("--only", nargs="+", metavar="FILE", help="Limit the run to these file names.")
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT_DIR)
    parser.add_argument("--concurrency", type=int, default=MAX_CONCURRENCY)
    parser.add_argument("--force", action="store_true", help="Generate again even when the file exists.")
    parser.add_argument("--reencode", action="store_true", help="Also trim and compress existing files to 24 kbps mono.")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--verify-only", action="store_true")
    parser.add_argument("--prune", action="store_true", help="List recordings the course no longer uses (requires --all).")
    parser.add_argument("--yes", action="store_true", help="With --prune: delete the listed files.")
    args = parser.parse_args()
    if args.prune and (not args.all or args.only):
        parser.error("--prune needs --all without --only")

    if args.all:
        jobs = collect_all_repo_audio_jobs()
    else:
        jobs = collect_audio_jobs(
            CurriculumBundle.model_validate(json.loads(args.input.read_text(encoding="utf-8")))
        )
    if args.only:
        unknown = set(args.only) - {job.filename for job in jobs}
        if unknown:
            parser.error(f"unknown files: {sorted(unknown)}")
        jobs = [job for job in jobs if job.filename in args.only]

    output_dir: Path = args.output_dir
    if args.prune:
        return prune(jobs, output_dir, confirmed=args.yes)
    if args.verify_only:
        return 0 if report_library(jobs, output_dir) else 1

    to_generate = [j for j in jobs if args.force or not is_valid_mp3(output_dir / j.filename)]
    generating = {job.filename for job in to_generate}
    to_reencode = []
    if args.reencode:
        for job in jobs:
            info = read_mp3_info(output_dir / job.filename)
            if job.filename not in generating and info is not None and not info.is_compact:
                to_reencode.append(output_dir / job.filename)
    print(f"To generate: {len(to_generate)}, to re-encode: {len(to_reencode)}", flush=True)
    if args.dry_run:
        return 0

    output_dir.mkdir(parents=True, exist_ok=True)
    TEMP_DIR.mkdir(exist_ok=True)
    try:
        failed = reencode_library(to_reencode)
        failed += asyncio.run(synthesize_all(to_generate, output_dir, args.concurrency))
    except KeyboardInterrupt:
        print("Stopped. Run the same command to continue.")
        return 1
    finally:
        shutil.rmtree(TEMP_DIR, ignore_errors=True)
        if args.all and not args.only and output_dir == DEFAULT_OUTPUT_DIR:
            write_pending(jobs, output_dir)

    complete = report_library(jobs, output_dir)
    if failed or (args.reencode and not complete):
        print("NOT FINISHED: run the same command again, it continues where it stopped.")
        return 1
    print("DONE")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
