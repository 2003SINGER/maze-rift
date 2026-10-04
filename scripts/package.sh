#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p dist
git archive --format=zip --prefix=maze-rift/ --output=dist/maze-rift-v0.1.0.zip HEAD
printf '已生成 dist/maze-rift-v0.1.0.zip（仅已提交文件）\n'
