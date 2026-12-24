"""Offline tests for audio naming, silence trimming and MP3 checks."""

from __future__ import annotations

import subprocess
from pathlib import Path

import imageio_ffmpeg
import pytest

import generate_audio
from audio_codec import encode_compact, read_mp3_info
from generate_audio import AudioJob, build_jobs, prune, reencode_library, voice_for


def make_mp3(path: Path, expression: str, seconds: float) -> Path:
    subprocess.run(
        [
            imageio_ffmpeg.get_ffmpeg_exe(), "-loglevel", "error", "-y",
            "-f", "lavfi", "-i", f"aevalsrc={expression}:s=24000:d={seconds}",
            "-b:a", "48k", str(path),
        ],
        check=True,
    )
    return path


# 0.5 s pause, 0.1 s quiet onset at -40 dB, 0.4 s loud, 0.1 s quiet end at -40 dB, 0.9 s pause.
WORD = (
    "'sin(2*PI*900*t)*(between(t,0.5,0.6)*0.01+between(t,0.6,1.0)*0.5+between(t,1.0,1.1)*0.01)'"
)


def test_trimming_keeps_quiet_consonants_and_margins(tmp_path: Path) -> None:
    source = make_mp3(tmp_path / "word.mp3", WORD, 2.0)
    before = read_mp3_info(source)
    assert before is not None and before.max_kbps == 48 and not before.is_compact

    after = encode_compact(source, tmp_path / "out.mp3")
    assert after.is_compact and after.sample_rate == 24_000
    # 0.10 lead + 0.6 of sound + 0.15 tail, plus encoder padding.
    assert 0.83 <= after.duration_sec <= 1.0


def test_silent_result_is_rejected_and_old_file_is_kept(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(generate_audio, "TEMP_DIR", tmp_path / "tmp")
    (tmp_path / "tmp").mkdir()
    good = make_mp3(tmp_path / "good.mp3", WORD, 2.0)
    silent = make_mp3(tmp_path / "silent.mp3", "0", 2.0)
    original = silent.read_bytes()

    assert reencode_library([good, silent]) == 1
    assert silent.read_bytes() == original
    info = read_mp3_info(good)
    assert info is not None and info.is_compact
    assert list((tmp_path / "tmp").iterdir()) == []


def test_damaged_files_are_detected(tmp_path: Path) -> None:
    data = make_mp3(tmp_path / "word.mp3", WORD, 2.0).read_bytes()
    broken = tmp_path / "broken.mp3"
    for content in (b"", data[:-7], data[: len(data) // 2] + b"xx" + data[len(data) // 2 :]):
        broken.write_bytes(content)
        assert read_mp3_info(broken) is None
    assert read_mp3_info(tmp_path / "missing.mp3") is None


def test_name_collisions_are_errors_and_voices_are_stable() -> None:
    jobs = build_jobs([("a.mp3", "Hej!"), ("a.mp3", "hej"), ("b.mp3", "år")])
    assert [job.filename for job in jobs] == ["a.mp3", "b.mp3"]
    assert jobs[1].voice == voice_for("b.mp3")
    for second in (("ar.mp3", "är"), ("AR.mp3", "år")):
        with pytest.raises(ValueError, match="collision"):
            build_jobs([("ar.mp3", "år"), second])


def test_prune_deletes_only_after_confirmation(tmp_path: Path) -> None:
    for name in ("used.mp3", "old.mp3"):
        (tmp_path / name).write_bytes(b"x")
    jobs = [AudioJob("used.mp3", "x", voice_for("used.mp3"))]
    prune(jobs, tmp_path, confirmed=False)
    assert (tmp_path / "old.mp3").exists()
    prune(jobs, tmp_path, confirmed=True)
    assert [p.name for p in tmp_path.iterdir()] == ["used.mp3"]
