#!/usr/bin/env bash
# Rebuild the browser-only official KataGo Search/AsyncBot module.
# Rebuild the bundled engine; does not deploy anything.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BASE="$ROOT/.engine-build"
UP="$BASE/katago-webgpu"
REV=d5ad1c0423dba989c60a2f06b1848e7eec2b5941
command -v emcc >/dev/null || { echo "Install Emscripten and activate its environment." >&2; exit 1; }
mkdir -p "$BASE/emsdk-shim" "$ROOT/public/engine"
printf '# Emscripten is already active\n' > "$BASE/emsdk-shim/emsdk_env.sh"
if [ ! -d "$UP/.git" ]; then
  git clone https://github.com/saigo-online/katago-webgpu.git "$UP"
  git -C "$UP" checkout --detach "$REV"
fi
test "$(git -C "$UP" rev-parse HEAD)" = "$REV"
# Reconstruct the exact, tested upstream modifications from a clean clone.
PATCH="$ROOT/scripts/katago-official-browser.patch"
if git -C "$UP" apply --reverse --check "$PATCH" 2>/dev/null; then
  echo "Official Search patch already applied"
else
  git -C "$UP" apply --check "$PATCH"
  git -C "$UP" apply "$PATCH"
fi
# Allow Eigen headers outside the original macOS build environment.
EIGEN_INCLUDE_DIR="${EIGEN_INCLUDE_DIR:-/usr/include/eigen3}"
if [ ! -d "$EIGEN_INCLUDE_DIR/Eigen" ] && [ -d /opt/homebrew/include/eigen3/Eigen ]; then
  EIGEN_INCLUDE_DIR=/opt/homebrew/include/eigen3
fi
test -d "$EIGEN_INCLUDE_DIR/Eigen" || { echo "Set EIGEN_INCLUDE_DIR to Eigen headers" >&2; exit 1; }
export EIGEN_INCLUDE_DIR
export CPATH="$EIGEN_INCLUDE_DIR${CPATH:+:$CPATH}"
(
  cd "$UP"
  EMSDK_DIR="$BASE/emsdk-shim" EM_CACHE="$BASE/emcache" \
    KGE_OBJ_DIR="$UP/cpp/build-wasm/obj-official" MT=1 bash scripts/build-eval.sh
)
# Emscripten's generated runtime assumes the script that created its Worker
# is the pthread entrypoint. importScripts inside our outer Worker violates this:
# tell child threads to load the actual generated module.
python3 - "$UP/web/demo/kataeval-mt.js" <<'PY'
from pathlib import Path
import sys
p=Path(sys.argv[1])
s=p.read_text()
old='var pthreadMainJs=_scriptName;'
assert s.count(old)==1, 'Unexpected Emscripten runtime, do not ship'
p.write_text(s.replace(old,'var pthreadMainJs=locateFile("kataeval-mt.js");',1))
PY
for asset in kataeval-mt.js kataeval-mt.wasm; do
  test -s "$UP/web/demo/$asset"
  cp "$UP/web/demo/$asset" "$ROOT/public/engine/$asset"
done
du -h "$ROOT/public/engine/kataeval-mt.wasm"
