#!/usr/bin/env bash
# Ensure Node exists, dependencies are installed, then run dev / server (or any npm script).
set -e

log() {
  printf '[bootstrap %s] %s\n' "$(date -u +%H:%M:%S)" "$*"
}

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

log "Checking Node.js..."
bash "$ROOT/scripts/ensure-node.sh"
# ensure-node.sh may have installed Node into a user prefix.
if [ -x "${HOME:-/tmp}/.local/node/bin/node" ]; then
  export PATH="${HOME:-/tmp}/.local/node/bin:$PATH"
fi
hash -r

# Some mounts (e.g. Windows folders shared into a Linux sandbox via virtiofs) reject
# symlinks. npm links node_modules/.bin with symlinks, and node-gyp symlinks python3
# into build/node_gyp_bins, so both fail with EPERM there.
NO_SYMLINKS=0
probe="$ROOT/.symlink-probe-$$"
if ln -s package.json "$probe" 2>/dev/null; then
  rm -f "$probe"
else
  NO_SYMLINKS=1
  log "Filesystem does not support symlinks — using --no-bin-links and building native addons outside the workspace."
fi

sqlite_loads() {
  node -e "require('better-sqlite3')(':memory:').close()" >/dev/null 2>&1
}

ensure_build_tools() {
  if command -v python3 >/dev/null 2>&1 && command -v make >/dev/null 2>&1 && command -v g++ >/dev/null 2>&1; then
    return 0
  fi
  log "Installing native build tools (python3, make, g++) for better-sqlite3..."
  local sudo=""
  if [ "$(id -u)" -ne 0 ] && command -v sudo >/dev/null 2>&1; then sudo="sudo"; fi
  if command -v apt-get >/dev/null 2>&1; then
    DEBIAN_FRONTEND=noninteractive $sudo apt-get update
    DEBIAN_FRONTEND=noninteractive $sudo apt-get install -y python3 make g++
  elif command -v apk >/dev/null 2>&1; then
    $sudo apk add --no-cache python3 make g++
  elif command -v dnf >/dev/null 2>&1; then
    $sudo dnf install -y python3 make gcc-c++
  else
    log "WARNING: python3/make/g++ missing and no known package manager; the native build may fail."
  fi
}

# Compile better-sqlite3 in a temp dir on the local filesystem, then copy the .node file in.
build_sqlite_outside() {
  local version tmp built
  version="$(node -p "require('./node_modules/better-sqlite3/package.json').version")"
  ensure_build_tools
  tmp="$(mktemp -d)"
  log "Building better-sqlite3@$version in $tmp..."
  (
    cd "$tmp"
    printf '{"name":"native-build","private":true}\n' > package.json
    npm install --no-save --no-audit --no-fund --loglevel=warn "better-sqlite3@$version"
  )
  built="$tmp/node_modules/better-sqlite3/build/Release/better_sqlite3.node"
  if [ ! -f "$built" ]; then
    log "ERROR: better-sqlite3 build did not produce $built" >&2
    rm -rf "$tmp"
    exit 1
  fi
  mkdir -p node_modules/better-sqlite3/build/Release
  cp "$built" node_modules/better-sqlite3/build/Release/
  rm -rf "$tmp"
}

if [ ! -f node_modules/vite/bin/vite.js ] || [ ! -d node_modules/express ]; then
  log "Installing npm dependencies (network-heavy; progress below)..."
  if [ "$NO_SYMLINKS" = 1 ]; then
    npm install --loglevel=info --no-bin-links --ignore-scripts
    # Replay the install scripts that matter, without symlinks.
    node node_modules/esbuild/install.js || true
    sqlite_loads || build_sqlite_outside
    npm run postinstall --ignore-scripts=false || true
  else
    npm install --loglevel=info
  fi
  log "npm dependencies installed."
else
  log "node_modules present — skipping npm install."
fi

# A native addon built under another Node version (e.g. before an upgrade) won't load.
if ! sqlite_loads; then
  log "better-sqlite3 does not load under Node $(node -v) — rebuilding it."
  if [ "$NO_SYMLINKS" = 1 ]; then
    build_sqlite_outside
  else
    npm rebuild better-sqlite3
  fi
  sqlite_loads || { log "ERROR: better-sqlite3 still fails to load." >&2; exit 1; }
fi

CMD="${1:-dev}"
shift || true

log "Starting app: $CMD"

case "$CMD" in
  dev)
    exec node scripts/dev-dual.mjs
    ;;
  server)
    exec node --watch server/index.js
    ;;
  *)
    exec npm run "$CMD" -- "$@"
    ;;
esac
