#!/usr/bin/env bash
set -euo pipefail

# Build a portable Windows executable using pure Go. No Windows SDK or C compiler.
PFU_PROJECT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
PFU_GO_BIN="${PFU_GO_BIN:-${PFU_PROJECT_DIR}/../tools/go/bin/go}"
PFU_TARGET="${1:-amd64}"

if [[ ! -x "$PFU_GO_BIN" ]]; then
  PFU_GO_BIN="$(command -v go || true)"
fi
if [[ -z "$PFU_GO_BIN" ]] || ! "$PFU_GO_BIN" version >/dev/null 2>&1; then
  printf '%s\n' 'Go compiler unavailable. Set PFU_GO_BIN to the Go executable.' >&2
  exit 1
fi

case "$PFU_TARGET" in
  amd64|arm64) PFU_ARCHITECTURES=("$PFU_TARGET") ;;
  all) PFU_ARCHITECTURES=(amd64 arm64) ;;
  *) printf '%s\n' 'Usage: ./build-windows.sh [amd64|arm64|all]' >&2; exit 2 ;;
esac

cd -- "$PFU_PROJECT_DIR"
export GOCACHE="${PFU_GO_CACHE:-${PFU_PROJECT_DIR}/../tools/go-cache}"
export GOPATH="${PFU_GO_PATH:-${PFU_PROJECT_DIR}/../tools/go-path}"
export GOTMPDIR="${PFU_GO_TMP:-${PFU_PROJECT_DIR}/../tools/go-tmp}"
export GOTOOLCHAIN=local
mkdir -p dist "$GOCACHE" "$GOPATH" "$GOTMPDIR"

for PFU_ARCH in "${PFU_ARCHITECTURES[@]}"; do
  PFU_OUTPUT="dist/PFUStudio-windows-${PFU_ARCH}.exe"
  CGO_ENABLED=0 GOOS=windows GOARCH="$PFU_ARCH" "$PFU_GO_BIN" build \
    -buildvcs=false -trimpath -ldflags='-H=windowsgui -s -w' -o "$PFU_OUTPUT" .
  printf 'Built %s\n' "$PFU_OUTPUT"
done
