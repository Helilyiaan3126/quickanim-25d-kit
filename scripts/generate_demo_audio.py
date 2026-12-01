"""Synthesize three stereo chimes for the four-second demonstration."""
import argparse
from pathlib import Path
import wave

import numpy as np


def generate_audio(output):
    output = Path(output)
    rate = 48_000
    audio = np.zeros((rate * 4, 2), dtype=np.float64)
    time = np.arange(round(0.64 * rate)) / rate
    envelope = np.minimum(time / 0.012, 1) * np.exp(-time * 5.2)
    envelope *= np.clip((0.64 - time) / 0.055, 0, 1)
    phase = 2 * np.pi
    for start, frequency, pan in [(0.4, 554.37, -0.16), (1.6, 659.25, 0.12), (2.8, 783.99, 0.03)]:
        signal = np.sin(phase * frequency * time)
        signal += 0.18 * np.sin(phase * frequency * 2.01 * time)
        signal *= envelope * 0.33
        offset = round(start * rate)
        gains = np.sqrt([(1 - pan) / 2, (1 + pan) / 2])
        audio[offset:offset + len(signal)] += signal[:, None] * gains
    pcm = np.rint(np.clip(audio, -1.0, 1.0) * 32767).astype("<i2")
    output.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(output), "wb") as file:
        file.setparams((2, 2, rate, 0, "NONE", "not compressed"))
        file.writeframes(pcm.tobytes())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    generate_audio(parser.parse_args().out)
