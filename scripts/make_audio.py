#!/usr/bin/env python3
"""Synthesise a royalty-free placeholder soundtrack: 112.5 BPM kick/hat/bass loop + SFX cues
from the episode JSON (meta.sfx). Pure numpy, fixed seed => byte-identical output.
usage: python3 scripts/make_audio.py --episode examples/demo-episode/episode.json --out out/demo/audio.wav
Replace with your own licensed music by passing --audio to scripts/mux.py instead."""
import argparse, json, wave
from pathlib import Path
import numpy as np

SR = 48000
FPS = 30

def env(n, decay):
    return np.exp(-np.arange(n) / (SR * decay))

def kick(n=int(SR * 0.28)):
    t = np.arange(n) / SR
    f = 50 + 110 * np.exp(-t * 28)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * env(n, 0.10)

def noise(rng, n, decay):
    return rng.standard_normal(n) * env(n, decay)

def tone(freq, n, decay):
    t = np.arange(n) / SR
    return np.sin(2 * np.pi * freq * t) * env(n, decay)

def add(buf, start, snd, gain):
    s = int(start)
    if s >= len(buf): return
    e = min(len(buf), s + len(snd))
    buf[s:e] += snd[: e - s] * gain

def cue(name, rng):
    if name == "slam":  return kick(int(SR * 0.6)) * 1.2 + noise(rng, int(SR * 0.6), 0.08) * 0.35
    if name == "paper": return np.convolve(noise(rng, int(SR * 0.18), 0.05), np.ones(6) / 6, "same") * 0.5
    if name == "tick":  return tone(1800, int(SR * 0.05), 0.012) * 0.5
    if name == "click": return tone(1200, int(SR * 0.04), 0.01) * 0.6
    if name == "error": return (tone(220, int(SR * 0.25), 0.1) + tone(233, int(SR * 0.25), 0.1)) * 0.4
    if name == "power": return tone(330, int(SR * 0.5), 0.2) * 0.4
    return tone(900, int(SR * 0.05), 0.01) * 0.4

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--episode", required=True); ap.add_argument("--out", required=True)
    a = ap.parse_args()
    ep = json.load(open(a.episode, encoding="utf-8"))
    total = sum(s["durationFrames"] for s in ep["scenes"])
    bpm = ep["meta"].get("bpm", 112.5); off = ep["meta"].get("bpmOffsetSec", 0.0)
    n = int(SR * (total / FPS + 1.0))
    rng = np.random.default_rng(1125)
    buf = np.zeros(n)
    beat = 60.0 / bpm
    k, t = 0, off
    while t * SR < n:
        add(buf, t * SR, kick(), 0.8 if k % 4 == 0 else 0.6)
        add(buf, (t + beat / 2) * SR, noise(rng, int(SR * 0.05), 0.012), 0.12)
        add(buf, t * SR, tone([55, 55, 65.4, 49][(k // 4) % 4], int(SR * beat), 0.25), 0.35)
        k += 1; t += beat
    for c in ep["meta"].get("sfx", []):
        add(buf, c["atFrame"] / FPS * SR, cue(c["cue"], rng), 0.9)
    buf = np.tanh(buf * 2.5)            # soft-clip the mix bus: keeps peak/loudness ratio loudnorm-friendly
    buf /= max(1e-9, np.abs(buf).max()) / 0.8
    Path(a.out).parent.mkdir(parents=True, exist_ok=True)
    with wave.open(a.out, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((buf * 32767).astype("<i2").tobytes())
    print(f"wrote {a.out}: {len(buf)/SR:.2f}s @ {bpm} BPM, {len(ep['meta'].get('sfx', []))} cues")
main()
