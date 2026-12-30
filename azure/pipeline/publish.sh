#!/usr/bin/env bash
# Runs only in the approved stage of the pipeline. Version files go to a write-once container; release.json goes last.
# Until the last line, customers see the earlier release.
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
workspace="${PIPELINE_WORKSPACE:?This script runs in the pipeline only}"
: "${SEQUENCE:?}" "${FILES_URL:?}" "${ACCOUNT:?}" "${VAULT:?}" "${KEY:?}"
cd "$root/azure/pipeline"
output="$workspace/release"
version="$(node -p "require('$root/azure/infra/backend.json').backendVersion")"
storage() { az storage blob "$@" --account-name "$ACCOUNT" --auth-mode login --only-show-errors; }

node scripts/find-secrets.mjs

# The list that is public now. Its number must be lower, and it becomes "previous". Only the very first release has none.
previous=()
if [ "$(storage exists --container-name index --name release.json --query exists --output tsv)" = true ]; then
  storage download --container-name index --name release.json --file "$workspace/previous.json" --output none
  previous=(--previous "$workspace/previous.json")
fi
advisories=()
if [ -f advisories.json ]; then advisories=(--advisories advisories.json); fi

node scripts/package-release.mjs --sequence "$SEQUENCE" --output "$output" --files-base-url "$FILES_URL" \
  --package "$workspace/backend-package/released-package.zip" --components "$workspace/backend-package/components.cdx.json" \
  "${previous[@]}" "${advisories[@]}"
node scripts/sign-release.mjs --output "$output" --vault "$VAULT" --key "$KEY"
node scripts/verify-release.mjs --from "$output"

# No --overwrite: an existing version stops the release, and the container refuses changes as well.
storage upload-batch --destination files --destination-path "$version" --source "$output/$version" --overwrite false --output none
storage upload --container-name index --name release.json.sig --file "$output/release.json.sig" --overwrite --content-cache no-store --output none
storage upload --container-name index --name release.json --file "$output/release.json" --overwrite --content-cache no-store --content-type application/json --output none

node scripts/verify-release.mjs --from "$(node -p "require('$root/app/src/product.json').releaseBaseUrl")"
