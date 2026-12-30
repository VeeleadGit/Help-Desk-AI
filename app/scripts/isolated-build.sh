#!/usr/bin/env bash
# Full production build in a temporary copy, so that colleagues working in this folder are not disturbed.
# Usage: scripts/isolated-build.sh [target folder for the .sppkg]
set -euo pipefail
app="$(cd "$(dirname "$0")/.." && pwd)"
out="${1:-$app/sharepoint/solution}"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
tar -C "$app" --exclude=./node_modules --exclude=./lib --exclude=./lib-commonjs --exclude=./lib-dts --exclude=./dist \
  --exclude=./temp --exclude=./release --exclude=./jest-output -cf - . | tar -C "$work" -xf -
ln -s "$app/node_modules" "$work/node_modules"
cd "$work"
npx heft build --clean --production
npx heft package-solution --production
mkdir -p "$out"
find "$work" -name '*.sppkg' -not -path '*/node_modules/*' -exec cp {} "$out/" \;
ls -l "$out"/*.sppkg
