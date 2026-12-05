#!/usr/bin/env python3
"""Frames + audio -> mp4. Two-pass loudnorm to -14 LUFS / -2.0 dBTP target (QA gate: <= -1.0 dBTP), 1.2 s fade-out, AAC 192k.
usage: python3 scripts/mux.py --frames out/demo/frames --audio out/demo/audio.wav --out out/demo/demo.mp4
       [--fps 30] [--crf 20] [--preset medium] [--threads 8]"""
import argparse, json, math, re, subprocess, sys
from pathlib import Path

TARGET = "loudnorm=I=-14:TP=-2.0:LRA=11"

def ffmpeg(args, capture=True):
    p = subprocess.run(["ffmpeg", "-hide_banner", "-nostdin", "-nostats", *args],
                       stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
    if p.returncode:
        sys.exit("ffmpeg failed:\n" + "\n".join(p.stderr.splitlines()[-12:]))
    return p.stderr

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--frames", required=True); ap.add_argument("--audio", required=True)
    ap.add_argument("--out", required=True); ap.add_argument("--fps", type=int, default=30)
    ap.add_argument("--crf", type=int, default=20); ap.add_argument("--preset", default="medium")
    ap.add_argument("--threads", type=int, default=0)
    a = ap.parse_args()
    frames = Path(a.frames)
    Path(a.out).parent.mkdir(parents=True, exist_ok=True)
    n = len(list(frames.glob("f[0-9][0-9][0-9][0-9].png")))
    if not n: sys.exit(f"no frames in {frames}")
    if not Path(a.audio).is_file(): sys.exit(f"missing audio {a.audio} (run scripts/make_audio.py or pass your own)")
    dur = n / a.fps
    fade = min(1.2, dur)
    prep = f"atrim=duration={dur:.3f},asetpts=PTS-STARTPTS,afade=t=out:st={dur-fade:.3f}:d={fade:.3f},"
    log = ffmpeg(["-i", a.audio, "-af", prep + TARGET + ":print_format=json", "-f", "null", "-"])
    m = re.search(r'\{\s*"input_i"\s*:.*?\}', log, re.S)
    st = json.loads(m.group())
    fields = {"measured_I": "input_i", "measured_TP": "input_tp", "measured_LRA": "input_lra",
              "measured_thresh": "input_thresh", "offset": "target_offset"}
    second = TARGET + "".join(f":{k}={st[v]}" for k, v in fields.items()) + ":linear=true"
    ffmpeg(["-y", "-framerate", str(a.fps), "-start_number", "0", "-i", str(frames / "f%04d.png"),
            "-i", a.audio, "-map", "0:v:0", "-map", "1:a:0", "-af", prep + second, "-t", f"{dur:.3f}",
            "-c:v", "libx264", "-preset", a.preset, "-crf", str(a.crf), "-pix_fmt", "yuv420p",
            "-threads", str(a.threads), "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
            "-movflags", "+faststart", a.out])
    print(f"wrote {a.out}: {n} frames, {dur:.3f}s")
main()
