#!/usr/bin/env bash
# Ensure Node.js >= MIN_NODE_MAJOR and npm are available (Linux/macOS, Docker sandboxes, etc.).
# Several dependencies (better-sqlite3, concurrently) require Node >= 22.
set -e

MIN_NODE_MAJOR="${MIN_NODE_MAJOR:-22}"
NODE_LINE="${NODE_LINE:-v22.x}"
USER_NODE_DIR="${HOME:-/tmp}/.local/node"

log() {
  printf '[bootstrap %s] %s\n' "$(date -u +%H:%M:%S)" "$*"
}

# Pick up a Node previously installed into the user prefix.
if [ -x "$USER_NODE_DIR/bin/node" ]; then
  export PATH="$USER_NODE_DIR/bin:$PATH"
fi

node_major() {
  node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0
}

if command -v node >/dev/null 2>&1 && command -v npm >/dev/null 2>&1; then
  if [ "$(node_major)" -ge "$MIN_NODE_MAJOR" ]; then
    log "Node $(node -v), npm $(npm -v) — already installed, skipping."
    exit 0
  fi
  log "Node $(node -v) is too old (need >= $MIN_NODE_MAJOR); upgrading."
else
  log "Node.js not found; starting install (CPU may stay low while downloads run)."
fi

SUDO=""
if [ "$(id -u)" -ne 0 ] && command -v sudo >/dev/null 2>&1 && sudo -n true 2>/dev/null; then
  SUDO="sudo"
fi

install_official_tarball() {
  local os arch base file tmp prefix
  case "$(uname -s)" in
    Linux) os=linux ;;
    Darwin) os=darwin ;;
    *) return 1 ;;
  esac
  case "$(uname -m)" in
    x86_64|amd64) arch=x64 ;;
    aarch64|arm64) arch=arm64 ;;
    *) return 1 ;;
  esac
  command -v curl >/dev/null 2>&1 || return 1
  # musl (Alpine) can't run the official glibc build.
  if [ "$os" = linux ] && ldd --version 2>&1 | grep -qi musl; then
    return 1
  fi

  base="https://nodejs.org/dist/latest-${NODE_LINE}"
  file="$(curl -fsSL "$base/SHASUMS256.txt" | awk -v p="-${os}-${arch}.tar.gz" '$2 ~ p"$" {print $2; exit}')"
  [ -n "$file" ] || return 1

  tmp="$(mktemp -d)"
  log "Downloading $file from nodejs.org..."
  curl -fsSL "$base/$file" -o "$tmp/$file"
  (cd "$tmp" && curl -fsSL "$base/SHASUMS256.txt" | grep " $file\$" | sha256sum -c - >/dev/null)

  if [ -w /usr/local ] || [ -n "$SUDO" ]; then
    prefix=/usr/local
  else
    prefix="$USER_NODE_DIR"
    mkdir -p "$prefix"
  fi
  log "Extracting into $prefix..."
  $SUDO tar -xzf "$tmp/$file" -C "$prefix" --strip-components=1 --no-same-owner
  rm -rf "$tmp"
  export PATH="$prefix/bin:$PATH"
  hash -r
}

if ! install_official_tarball; then
  log "Official tarball install unavailable; falling back to the system package manager."
  if command -v apk >/dev/null 2>&1; then
    $SUDO apk add --no-cache nodejs npm
  elif command -v brew >/dev/null 2>&1; then
    brew install node@22 && brew link --overwrite --force node@22
  elif command -v apt-get >/dev/null 2>&1; then
    export DEBIAN_FRONTEND=noninteractive
    $SUDO apt-get update
    $SUDO apt-get install -y nodejs npm
  elif command -v dnf >/dev/null 2>&1; then
    $SUDO dnf install -y nodejs npm
  else
    log "ERROR: Could not install Node.js >= $MIN_NODE_MAJOR. Install it manually from https://nodejs.org/" >&2
    exit 1
  fi
fi

if ! command -v node >/dev/null 2>&1; then
  log "ERROR: Install finished but 'node' is still not on PATH." >&2
  exit 1
fi
if [ "$(node_major)" -lt "$MIN_NODE_MAJOR" ]; then
  log "ERROR: Node $(node -v) installed, but >= $MIN_NODE_MAJOR is required. Install it from https://nodejs.org/" >&2
  exit 1
fi

log "Node install done: Node $(node -v), npm $(npm -v)"
