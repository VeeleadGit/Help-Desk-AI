#!/usr/bin/env bash
# Every check of the build, one function per area. The pipeline and developers call the same commands:
#   bash azure/pipeline/ci.sh infra release           some areas
#   bash azure/pipeline/ci.sh all                     everything
# SKIP_INSTALL=1 uses the node_modules that are already there. TOOLS=<folder> holds the tools of tools.sh.
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
tools="${TOOLS:-$root/.tools}"
export BICEP="${BICEP:-$tools/bicep}"
pwsh="${PWSH:-pwsh}"

install() { # A clean install from the lock file, without scripts of packages.
  [ "${SKIP_INSTALL:-}" = 1 ] || npm ci --ignore-scripts --no-fund --no-audit
}

app() {
  cd "$root/app"
  install
  npm run check
  npm run lint -- --max-warnings 0
  npm run build:isolated -- "${APP_OUTPUT:-$root/app-output}"
}

backend() {
  cd "$root/azure/backend"
  install
  # The generated types must fit the API contract.
  cp src/generated/contract.ts "${TMPDIR:-/tmp}/contract.before.ts"
  npm run generate
  if ! diff -q src/generated/contract.ts "${TMPDIR:-/tmp}/contract.before.ts"; then
    echo "src/generated/contract.ts is out of date: run npm run generate"; exit 1
  fi
  npm run package
  npm sbom --omit dev --sbom-format cyclonedx > out/components.cdx.json
}

infra() {
  cd "$root/azure/infra"
  node scripts/build.mjs --check
  node --test tests/infra.test.mjs
  "$pwsh" -NoProfile -File ../pipeline/scripts/template-test.ps1 -Toolkit "$tools/arm-ttk"
}

release() { # Packaging rules, then a test release with an unknown key. It is never published.
  cd "$root/azure/pipeline"
  node scripts/sync.mjs --check
  node --test tests/release.test.mjs
}

demo() {
  if [ ! -f "$root/demo/package.json" ]; then echo "No demo package"; return; fi
  cd "$root/demo"
  install
  npm test
  npm run build
}

security() { # Known weaknesses in what is delivered, and secrets in the source.
  (cd "$root/app" && npm audit --omit=dev --audit-level=high)
  (cd "$root/azure/backend" && npm audit --omit=dev --audit-level=high)
  node "$root/azure/pipeline/scripts/find-secrets.mjs"
}

online() { # Weekly: do the region tables of Microsoft still agree?
  cd "$root/azure/infra"
  node scripts/check-regions.mjs
}

areas=("$@")
if [ "${areas[*]}" = all ]; then areas=(app backend infra release demo security); fi
if [ ${#areas[@]} -eq 0 ]; then echo "Choose: app backend infra release demo security online, or all"; exit 2; fi
for area in "${areas[@]}"; do
  case "$area" in app|backend|infra|release|demo|security|online) ;; *) echo "Unknown area: $area"; exit 2 ;; esac
  echo "=== $area"
  ("$area")
done
echo "=== all chosen checks passed"
