#!/usr/bin/env bash
# Downloads the build tools in fixed versions into $1 and checks them. Prints nothing secret and installs nothing globally.
set -euo pipefail
target="${1:?folder}"
mkdir -p "$target"

fetch() { # address, file, SHA-256
  [ -f "$2" ] || curl -sSfL --retry 3 -o "$2" "$1"
  echo "$3  $2" | sha256sum --check --quiet
}
fetch https://github.com/Azure/bicep/releases/download/v0.50.24/bicep-linux-x64 "$target/bicep" 34ed5bae619f0f3ed2a131ea8b297a4a7236ca848ff31118a36732b52885a01f
chmod +x "$target/bicep"

# A Git commit ID proves the content by itself.
if [ ! -d "$target/arm-ttk/.git" ]; then
  git init -q "$target/arm-ttk"
  git -C "$target/arm-ttk" fetch -q --depth 1 https://github.com/Azure/arm-ttk 2aa61e7b9d4eb764c4e3bce7f07973adf633eeff
  git -C "$target/arm-ttk" checkout -q FETCH_HEAD
fi
echo "Tools are ready in $target"
