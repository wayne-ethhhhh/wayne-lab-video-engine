#!/usr/bin/env bash
# Capture benchmark: same 120-frame sample (frames 200-319: slide transition, calendar, poster), external wall-clock
# per configuration (includes Node + Chromium start-up), plus a SHA-256 over DECODED RGBA of all frames to prove identical pixels.
# usage: bash scripts/bench.sh   (writes out/bench/results.tsv)
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p out/bench; : > out/bench/results.tsv
dhash() { python3 - "$1" <<'P'
import sys,glob,hashlib
from PIL import Image
m=hashlib.sha256()
for f in sorted(glob.glob(sys.argv[1]+'/frames/*.png')): m.update(Image.open(f).convert('RGBA').tobytes())
print(m.hexdigest()[:12])
P
}
run() { # name workers isolate fastpng repaint
  rm -rf out/bench/$1; local t0=$(date +%s%N)
  node scripts/render.mjs --out out/bench/$1 --frames 200-319 --workers $2 --isolate $3 --fastpng $4 --repaint $5 > /dev/null
  local t1=$(date +%s%N)
  python3 -c "import sys; d=(int(sys.argv[2])-int(sys.argv[1]))/1e9; print('\t'.join([*sys.argv[3:8], f'{d:.1f}', f'{120/d:.2f}', sys.argv[8]]))" $t0 $t1 "$1" "$2" "$3" "$4" "$5" "$(dhash out/bench/$1)" | tee -a out/bench/results.tsv
}
echo -e "name\tworkers\tisolate\tfastpng\trepaint\twall_s\tfps\tdecoded_sha"
run baseline        1 0 0 full
run w8_shared       8 0 0 full
run w8_isolated     8 1 0 full
run w8_iso_fastpng  8 1 1 full
run w8_iso_fast_norepaint 8 1 1 off
