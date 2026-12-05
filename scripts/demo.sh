#!/usr/bin/env bash
# End to end: synth audio -> render all frames -> mux mp4 -> browser QA -> QA gate.
set -euo pipefail
cd "$(dirname "$0")/.."
P=examples/demo-episode/episode.json; O=out/demo
python3 scripts/make_audio.py --episode $P --out $O/audio.wav
node scripts/render.mjs --project $P --out $O ${WORKERS:+--workers $WORKERS}
python3 scripts/mux.py --frames $O/frames --audio $O/audio.wav --out $O/demo.mp4
node scripts/qa_browser.mjs --project $P --out $O
python3 scripts/qa.py --project $P --out $O --mp4 $O/demo.mp4
