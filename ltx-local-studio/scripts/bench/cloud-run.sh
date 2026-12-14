#!/usr/bin/env bash
# Runs benchmarks/cases.cloud.json on a box prepared by cloud-setup.sh, with the repo files in $W/studio and
# the generic input images in $W/private. ComfyUI listens on 127.0.0.1 only: reach it through SSH, never --listen 0.0.0.0.
# Usage on the box: bash cloud-run.sh <label> [case ids, comma separated; default all]
set -uo pipefail
W=${W:-/workspace}
label=${1:?usage: cloud-run.sh <label> [cases]}
export STUDIO_PRIVATE_DATA_DIR="$W/private" PATH="$W/node/bin:$PATH"
up() { curl -sf http://127.0.0.1:8188/system_stats >/dev/null; }
if ! up; then
  (cd "$W/ComfyUI" && nohup "$W/venv/bin/python" main.py --listen 127.0.0.1 --port 8188 >>"$W/comfyui.log" 2>&1 &)
  for _ in $(seq 300); do up && break; sleep 2; done
fi
cd "$W/studio/ltx-local-studio" || exit 2
node scripts/bench/run-cases.mjs --cases benchmarks/cases.cloud.json --case "${2:-all}" --label "$label"
echo "exit=$?"
