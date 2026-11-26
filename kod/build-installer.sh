#!/usr/bin/env bash
set -euo pipefail

PFU_PROJECT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
PFU_GO_BIN="${PFU_GO_BIN:-${PFU_PROJECT_DIR}/../tools/go/bin/go}"

if [[ ! -x "$PFU_GO_BIN" ]]; then
  PFU_GO_BIN="$(command -v go || true)"
fi
if [[ -z "$PFU_GO_BIN" ]] || ! "$PFU_GO_BIN" version >/dev/null 2>&1; then
  printf '%s\n' 'Go compiler unavailable. Set PFU_GO_BIN to the Go executable.' >&2
  exit 1
fi
if [[ ! -s "${PFU_PROJECT_DIR}/installer/payload.zip" ]]; then
  printf '%s\n' 'Missing verified installer/payload.zip. Prepare the release payload first.' >&2
  exit 1
fi

export GOCACHE="${PFU_GO_CACHE:-${PFU_PROJECT_DIR}/../tools/go-cache}"
export GOPATH="${PFU_GO_PATH:-${PFU_PROJECT_DIR}/../tools/go-path}"
export GOTMPDIR="${PFU_GO_TMP:-${PFU_PROJECT_DIR}/../tools/go-tmp}"
export GOTOOLCHAIN=local
mkdir -p "${PFU_PROJECT_DIR}/dist" "$GOCACHE" "$GOPATH" "$GOTMPDIR"

cd -- "${PFU_PROJECT_DIR}/installer"
CGO_ENABLED=0 GOOS=windows GOARCH=amd64 "$PFU_GO_BIN" build \
  -buildvcs=false -trimpath -ldflags='-H=windowsgui -s -w' \
  -o "${PFU_PROJECT_DIR}/dist/Zapisz_PFU_Studio.exe" .
printf '%s\n' 'Built dist/Zapisz_PFU_Studio.exe'
