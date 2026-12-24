"""Trim silence, encode compact MP3 files and check them frame by frame."""

from __future__ import annotations

import subprocess
from dataclasses import dataclass
from pathlib import Path

import imageio_ffmpeg

TARGET_KBPS = 24
TARGET_SAMPLE_RATE = 24_000

# Deliberately gentle: the quiet starts of h-, s-, sj- and the ends -t, -k sit well above
# this level, while the pauses edge-tts adds around the speech sit below it.
SILENCE_THRESHOLD_DB = -50
LEAD_SILENCE_SEC = 0.10
TAIL_SILENCE_SEC = 0.15

MIN_DURATION_SEC = 0.25
ENCODE_TIMEOUT_SEC = 60

_BITRATES_V1 = (0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320)
_BITRATES_V2 = (0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160)
_SAMPLE_RATES = {3: (44100, 48000, 32000), 2: (22050, 24000, 16000), 0: (11025, 12000, 8000)}


@dataclass(frozen=True)
class Mp3Info:
    duration_sec: float
    max_kbps: int
    sample_rate: int
    channels: int

    @property
    def is_compact(self) -> bool:
        return self.max_kbps <= TARGET_KBPS and self.channels == 1


def read_mp3_info(path: Path) -> Mp3Info | None:
    """Walk every MPEG Layer III frame. None means missing, truncated or damaged."""
    try:
        data = path.read_bytes()
    except OSError:
        return None
    end = len(data)
    if end >= 128 and data[-128:-125] == b"TAG":
        end -= 128
    pos = 0
    if data[:3] == b"ID3" and len(data) > 10:
        pos = 10 + (data[6] << 21 | data[7] << 14 | data[8] << 7 | data[9])

    duration = 0.0
    max_kbps = sample_rate = channels = frames = 0
    while pos < end:
        if pos + 4 > end or data[pos] != 0xFF or data[pos + 1] & 0xE0 != 0xE0:
            return None
        version = data[pos + 1] >> 3 & 3
        layer = data[pos + 1] >> 1 & 3
        bitrate_index = data[pos + 2] >> 4
        rate_index = data[pos + 2] >> 2 & 3
        if version == 1 or layer != 1 or bitrate_index in (0, 15) or rate_index == 3:
            return None
        kbps = (_BITRATES_V1 if version == 3 else _BITRATES_V2)[bitrate_index]
        rate = _SAMPLE_RATES[version][rate_index]
        samples = 1152 if version == 3 else 576
        size = samples // 8 * kbps * 1000 // rate + (data[pos + 2] >> 1 & 1)
        if pos + size > end:
            return None
        # The encoder's info frame carries no sound and may use another bitrate.
        header = data[pos : pos + 44]
        if frames or (b"Info" not in header and b"Xing" not in header):
            duration += samples / rate
            max_kbps = max(max_kbps, kbps)
            sample_rate = rate
            channels = 1 if data[pos + 3] >> 6 == 3 else 2
        frames += 1
        pos += size
    if not duration:
        return None
    return Mp3Info(duration, max_kbps, sample_rate, channels)


def encode_compact(source: Path, target: Path) -> Mp3Info:
    """Write a trimmed 24 kbps mono copy of source and check it. Raises on any problem."""
    before = read_mp3_info(source)
    if before is None:
        raise RuntimeError(f"{source.name}: the source file is damaged")

    def trim(keep: float) -> str:
        return (
            f"silenceremove=start_periods=1:start_threshold={SILENCE_THRESHOLD_DB}dB"
            f":start_silence={keep}:detection=peak"
        )

    result = subprocess.run(
        [
            imageio_ffmpeg.get_ffmpeg_exe(),
            "-hide_banner", "-loglevel", "error", "-nostdin", "-y",
            "-i", str(source),
            "-af", f"{trim(LEAD_SILENCE_SEC)},areverse,{trim(TAIL_SILENCE_SEC)},areverse",
            "-map_metadata", "-1", "-id3v2_version", "0",
            "-ac", "1", "-ar", str(TARGET_SAMPLE_RATE),
            "-c:a", "libmp3lame", "-b:a", f"{TARGET_KBPS}k",
            str(target),
        ],
        capture_output=True,
        timeout=ENCODE_TIMEOUT_SEC,
        check=False,
    )
    if result.returncode != 0:
        message = result.stderr.decode("utf-8", "replace").strip()
        raise RuntimeError(f"{source.name}: ffmpeg failed: {message[-300:]}")

    after = read_mp3_info(target)
    if after is None or not after.is_compact:
        raise RuntimeError(f"{source.name}: the encoded file is damaged")
    # The encoder pads the ends by a few frames, so allow a small margin upwards.
    if not MIN_DURATION_SEC <= after.duration_sec <= before.duration_sec + 0.15:
        raise RuntimeError(
            f"{source.name}: unexpected length {before.duration_sec:.2f}s -> {after.duration_sec:.2f}s"
        )
    return after
