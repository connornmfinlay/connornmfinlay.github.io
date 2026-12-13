#!/usr/bin/env bash
# Builds web exports of the Expo apps listed in portfolio.config.json into public/demos/<repo>/.
#
# Each app is built from a throwaway copy so the app's own repo is never modified:
#   - .env* files are NOT copied, so no EXPO_PUBLIC_* values get baked into a public bundle
#   - dependencies are installed fresh in the copy (the app's node_modules is never touched)
#   - an app.config.js is added that sets experiments.baseUrl to /demos/<repo>
#   - per-app "web" settings in the config can add web-only deps or wasm support
#
# Source for each app: $APPS_DIR/<repo> if it exists (local dev), else a shallow clone (CI).
# Usage: scripts/build-apps.sh [repo ...]   (default: every app with "demo": "app")
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APPS_DIR="${APPS_DIR:-$HOME/projects}"
OWNER="${GITHUB_OWNER:-connornmfinlay}"
BASE_PATH="${BASE_PATH:-}"            # "" for a user site, "/portfolio" for a project site
mkdir -p "$ROOT/.build-tmp"
WORK="$(mktemp -d "$ROOT/.build-tmp/apps.XXXXXX")"
trap 'rm -rf "$WORK"' EXIT

if [ $# -gt 0 ]; then
  apps=("$@")
else
  mapfile -t apps < <(node -e '
    const c=require(process.argv[1]);
    for (const r of c.featured) if (r.demo==="app") console.log(r.repo)' "$ROOT/portfolio.config.json")
fi

# webcfg <repo> deps|wasm  -> space-separated deps, or "1" if the flag is set
webcfg() {
  node -e '
    const c=require(process.argv[1]); const r=c.featured.find(f=>f.repo===process.argv[2])||{};
    const w=r.web||{};
    console.log(process.argv[3]==="deps" ? (w.deps||[]).join(" ") : (w[process.argv[3]] ? "1" : ""))' \
    "$ROOT/portfolio.config.json" "$1" "$2"
}

fail() { echo "    FAILED: $1"; grep -iE 'error|unable|cannot' "$log" | head -15 | sed 's/^/    /'
         cp "$log" "$ROOT/.build-tmp/$app.failed.log"; echo "    full log: .build-tmp/$app.failed.log"; status=1; }

status=0
for app in "${apps[@]}"; do
  echo "==> $app"
  src="$APPS_DIR/$app"
  copy="$WORK/$app"
  log="$WORK/$app.log"
  if [ -d "$src" ]; then
    rsync -a --exclude '.env*' --exclude '.git' --exclude 'node_modules' \
          --exclude '.claude' --exclude '.work' --exclude 'dist' "$src/" "$copy/"
  else
    # In CI, GH_TOKEN lets private app repos be cloned.
    git clone -q --depth 1 "https://${GH_TOKEN:+x-access-token:$GH_TOKEN@}github.com/$OWNER/$app.git" "$copy"
    rm -rf "$copy"/.env* "$copy/.git"
  fi

  if ! (cd "$copy" && npm ci --no-audit --no-fund --loglevel=error) >"$log" 2>&1; then fail "npm ci"; continue; fi

  deps="$(webcfg "$app" deps)"
  if [ -n "$deps" ]; then
    echo "    adding web deps: $deps"
    # shellcheck disable=SC2086
    if ! (cd "$copy" && npx expo install $deps) >>"$log" 2>&1; then fail "expo install"; continue; fi
  fi

  wasm="$(webcfg "$app" wasm)"
  if [ -n "$wasm" ]; then
    # expo-sqlite on web loads wa-sqlite.wasm as a Metro asset.
    if [ -f "$copy/metro.config.js" ]; then
      printf "\nmodule.exports.resolver.assetExts.push('wasm');\n" >> "$copy/metro.config.js"
    else
      printf "const { getDefaultConfig } = require('expo/metro-config');\nconst c = getDefaultConfig(__dirname);\nc.resolver.assetExts.push('wasm');\nmodule.exports = c;\n" > "$copy/metro.config.js"
    fi
  fi

  cat > "$copy/app.config.js" <<CFG
// Added by the portfolio build only; not part of the app repo.
module.exports = ({ config }) => ({
  ...config,
  web: { ...(config.web || {}), output: 'single' },
  experiments: { ...(config.experiments || {}), baseUrl: '${BASE_PATH}/demos/${app}' },
});
CFG

  out="$ROOT/public/demos/$app"
  rm -rf "$out"
  if ! (cd "$copy" && CI=1 npx expo export --platform web --output-dir "$out") >>"$log" 2>&1; then
    rm -rf "$out"; fail "expo export"; continue
  fi

  if [ -n "$wasm" ]; then
    # SharedArrayBuffer needs cross-origin isolation. GitHub Pages can't send COOP/COEP headers,
    # so a tiny service worker adds them (the coi-serviceworker approach).
    cp "$ROOT/scripts/coi-sw.js" "$out/coi-sw.js"
    reg="<script>if(!window.crossOriginIsolated&&'serviceWorker' in navigator){navigator.serviceWorker.register('${BASE_PATH}/demos/${app}/coi-sw.js').then(function(){return navigator.serviceWorker.ready}).then(function(){if(!sessionStorage.coiReload){sessionStorage.coiReload=1;location.reload();}});}else if(window.crossOriginIsolated){sessionStorage.removeItem('coiReload');}</script>"
    node -e 'const fs=require("fs");const f=process.argv[1];fs.writeFileSync(f,fs.readFileSync(f,"utf8").replace("<head>","<head>"+process.argv[2]))' "$out/index.html" "$reg"
  fi
  echo "    built -> public/demos/$app ($(du -sh "$out" | cut -f1))"
done
exit $status
