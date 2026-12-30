#!/usr/bin/env bash
# Makes the release folder: production build in a temporary copy, browser check of the finished package, demo build, licence texts, hash.
# Usage: npm run release [-- target folder]   (default: ../release). BUILD-REPORT.md in the target folder is left alone.
# Run "npm run check" and "npm run lint" first: this script does not repeat them.
set -euo pipefail
app="$(cd "$(dirname "$0")/.." && pwd)"
out="${1:-$app/../release}"
mkdir -p "$out"
out="$(cd "$out" && pwd)"
version="$(node -p "require('$app/package.json').version")"
solution="$(node -p "require('$app/config/package-solution.json').solution.version")"
[ "$solution" = "$version.0" ] || { echo "package.json says $version, config/package-solution.json says $solution. Run npm run sync-product." >&2; exit 1; }
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
file="helpdesk-app-$version.sppkg"

# Stops when the licence texts inside the app belong to other versions of the libraries.
node "$app/scripts/third-party-notices.mjs" "$work/THIRD-PARTY-NOTICES.txt"
bash "$app/scripts/isolated-build.sh" "$work" > "$work/build.log" 2>&1 || { tail -40 "$work/build.log" >&2; exit 1; }
node "$app/scripts/check-package.mjs" "$work/helpdesk-app.sppkg"
node "$app/../demo/build.mjs" "$work/demo"

rm -rf "$out/demo" "$out"/helpdesk-app-*.sppkg "$out"/helpdesk-app-*.sppkg.sha256
cp "$work/helpdesk-app.sppkg" "$out/$file"
cp "$work/THIRD-PARTY-NOTICES.txt" "$out/"
cp -r "$work/demo" "$out/demo"
(cd "$out" && sha256sum "$file" | tee "$file.sha256")
