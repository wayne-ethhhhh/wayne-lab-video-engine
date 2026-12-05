#!/usr/bin/env python3
"""Machine QA gate (frames + mp4 + episode JSON + qa_browser.json) -> <out>/qa_report.json + REPORT.md.
Exit code 1 if any check fails. Checks:
  frames      contiguous f0000.., valid 1080x1920 PNG, count == sum(durationFrames)
  assets      every component type has a .js file, every @font-face url exists, mp4 has a non-silent audio stream
  duration    video duration == frames/fps (+-1 frame), audio not shorter than video by > 0.1 s
  loudness    integrated -14 +-0.5 LUFS, true peak <= -1.0 dBTP (measured from the final mp4)
  safe_area   window.validateLayout() clean on every frame (from qa_browser.json)
  subtitles   caption schedule is gap/overlap free; no text overflow reported by the browser check
  determinism forward/reverse/same-frame-twice/jump/cold-start pixel hashes identical (from qa_browser.json)
  bg_shake    side-margin strips (x<60, x>=920; background only) must be static outside scene transitions
  slam        frame-to-frame change peaks uniquely at the slam cue frame (if the episode has one)
usage: python3 scripts/qa.py --project examples/demo-episode/episode.json --out out/demo --mp4 out/demo/demo.mp4"""
import argparse, json, re, subprocess, sys
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SHAKE_MAX = 0.5   # mean abs diff (0..255) allowed on the margin strips outside transitions

def run(cmd):
    return subprocess.run(cmd, capture_output=True, text=True)

def probe(mp4):
    p = run(["ffprobe", "-v", "error", "-show_streams", "-of", "json", mp4])
    return json.loads(p.stdout)["streams"]

def loudness(mp4):
    p = run(["ffmpeg", "-hide_banner", "-nostdin", "-i", mp4, "-map", "0:a:0", "-af", "loudnorm=I=-14:TP=-1.5:print_format=json", "-f", "null", "-"])
    m = re.search(r'\{\s*"input_i"\s*:.*?\}', p.stderr, re.S)
    j = json.loads(m.group())
    return float(j["input_i"]), float(j["input_tp"])

def max_volume(mp4):
    p = run(["ffmpeg", "-hide_banner", "-nostdin", "-i", mp4, "-map", "0:a:0", "-af", "volumedetect", "-f", "null", "-"])
    m = re.search(r"max_volume: (-?[\d.]+) dB", p.stderr)
    return float(m.group(1)) if m else None

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--project", default="examples/demo-episode/episode.json")
    ap.add_argument("--out", default="out/demo"); ap.add_argument("--mp4", default=None)
    a = ap.parse_args()
    out = Path(a.out); mp4 = a.mp4 or str(out / "demo.mp4")
    ep = json.loads(Path(a.project).read_text(encoding="utf-8"))
    fps = ep["fps"]; scenes = ep["scenes"]
    total = sum(s["durationFrames"] for s in scenes)
    res = {}

    # frames
    names = {p.name for p in (out / "frames").glob("f[0-9]*.png")}
    exp = {f"f{i:04d}.png" for i in range(total)}
    bad = []
    for n in sorted(names & exp):
        try:
            with Image.open(out / "frames" / n) as im:
                if im.format != "PNG" or im.size != (1080, 1920): bad.append(n)
                im.verify()
        except Exception: bad.append(n)
    res["frames"] = {"pass": names == exp and not bad, "expected": total, "found": len(names),
                     "missing": sorted(exp - names)[:20], "extra": sorted(names - exp)[:20], "bad": bad[:20]}

    # assets
    comp_missing = sorted({c["type"] for s in scenes for c in s["components"] if not (ROOT / "kit/components" / f"{c['type']}.js").is_file()})
    css = (ROOT / "kit/design/fonts.css").read_text(encoding="utf-8")
    font_missing = [u for u in re.findall(r'url\("([^"]+)"\)', css) if not (ROOT / "kit/design" / u).resolve().is_file()]
    streams = probe(mp4) if Path(mp4).is_file() else []
    vs = next((s for s in streams if s["codec_type"] == "video"), None)
    au = next((s for s in streams if s["codec_type"] == "audio"), None)
    mv = max_volume(mp4) if au else None
    res["assets"] = {"pass": not comp_missing and not font_missing and bool(vs) and bool(au) and mv is not None and mv > -40,
                     "missingComponents": comp_missing, "missingFonts": font_missing, "hasVideo": bool(vs), "hasAudio": bool(au), "audioMaxVolumeDb": mv}

    # duration
    if vs and au:
        vd, ad = float(vs["duration"]), float(au["duration"])
        res["duration"] = {"pass": abs(vd - total / fps) <= 1 / fps + 1e-3 and ad >= vd - 0.1 and (vs["width"], vs["height"], vs["r_frame_rate"]) == (1080, 1920, f"{fps}/1"),
                           "expectedSec": total / fps, "videoSec": vd, "audioSec": ad, "size": [vs["width"], vs["height"]], "fps": vs["r_frame_rate"]}
        i, tp = loudness(mp4)
        res["loudness"] = {"pass": abs(i + 14) <= 0.5 and tp <= -1.0, "integratedLUFS": i, "truePeakDBTP": tp}
    else:
        res["duration"] = {"pass": False, "error": "no mp4 / streams"}; res["loudness"] = {"pass": False, "error": "no audio"}

    # browser-side results
    bj = out / "qa_browser.json"
    if bj.is_file():
        b = json.loads(bj.read_text(encoding="utf-8"))
        res["safe_area"] = {"pass": b["layout"]["pass"], "framesChecked": b["layout"]["framesChecked"], "failures": b["layout"]["failures"][:10]}
        res["determinism"] = {"pass": all(v["pass"] for v in b["determinism"].values()),
                              **{k: {"pass": v["pass"], "tested": len(v["testedFrames"]), "fail": v["failFrames"][:10]} for k, v in b["determinism"].items()}}
        overflow = [f for f in b["layout"]["failures"] if any("overflow" in e.lower() or "溢出" in e for e in f["errors"])]
        caps = sorted(ep["meta"].get("captions", []), key=lambda c: c["fromFrame"])
        gaps = [(x["toFrame"], y["fromFrame"]) for x, y in zip(caps, caps[1:]) if x["toFrame"] != y["fromFrame"]]
        res["subtitles"] = {"pass": not overflow and not gaps and bool(caps) and caps[-1]["toFrame"] <= total,
                            "captions": len(caps), "scheduleGapsOrOverlaps": gaps, "overflowFrames": [f["frame"] for f in overflow][:10]}
    else:
        for k in ("safe_area", "determinism", "subtitles"): res[k] = {"pass": False, "error": "qa_browser.json missing (run scripts/qa_browser.mjs)"}

    # motion: margin strips + slam
    if res["frames"]["pass"]:
        trans = set(); st = 0
        for s in scenes:
            t = s.get("transitionIn") or {}
            for f in range(st, st + (t.get("frames", 0) if t.get("type") != "cut" else 0) + 3): trans.add(f)
            st += s["durationFrames"]
        prev = None; D = []; M = []
        for i in range(total):
            im = np.asarray(Image.open(out / "frames" / f"f{i:04d}.png").convert("RGB").resize((270, 480), Image.BILINEAR)).astype(np.float32)
            if prev is not None:
                D.append(float(np.abs(im[57:375, 15:230] - prev[57:375, 15:230]).mean()))
                M.append(float((np.abs(im[57:375, :15] - prev[57:375, :15]).mean() + np.abs(im[57:375, 230:] - prev[57:375, 230:]).mean()) / 2))
            prev = im
        shake = [(i + 1, round(m, 4)) for i, m in enumerate(M) if (i + 1) not in trans and m > SHAKE_MAX]
        res["bg_shake"] = {"pass": not shake, "threshold": SHAKE_MAX, "maxOutsideTransitions": max([m for i, m in enumerate(M) if (i + 1) not in trans], default=0), "violations": shake[:20]}
        cues = [c["atFrame"] for c in ep["meta"].get("sfx", []) if c["cue"] == "slam"]
        if cues and cues[0] < total:
            h = cues[0]; lo = max(1, h - 15); win = {f: D[f - 1] for f in range(lo, min(total, h + 16))}
            peak = max(win, key=win.get)
            res["slam"] = {"pass": peak == h, "slamFrame": h, "peakFrame": peak, "diffAtSlam": D[h - 1]}
    else:
        res["bg_shake"] = {"pass": False, "error": "frames invalid"}

    ok = all(v["pass"] for v in res.values())
    (out / "qa_report.json").write_text(json.dumps({"pass": ok, "checks": res}, indent=1, ensure_ascii=False))
    lines = ["# QA report", "", f"Overall: **{'PASS' if ok else 'FAIL'}**", "", "| check | result |", "|---|---|"]
    lines += [f"| {k} | {'PASS' if v['pass'] else 'FAIL'} |" for k, v in res.items()]
    (out / "REPORT.md").write_text("\n".join(lines) + "\n")
    for k, v in res.items(): print(f"{'PASS' if v['pass'] else 'FAIL'}  {k}")
    print("OVERALL", "PASS" if ok else "FAIL")
    sys.exit(0 if ok else 1)
main()
