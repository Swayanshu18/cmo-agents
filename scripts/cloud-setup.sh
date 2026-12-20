#!/usr/bin/env bash
# Prepares Grok Bot's cloud computer (Debian Linux) for the HireAnything marketing tools.
# Safe to run again: it only installs what is missing. Run it after "Recover", "Reset" or a computer
# update, which keep /workspace but remove node_modules and installed packages.
# Everything it downloads comes from the official source and is checked against the published checksum.
set -euo pipefail
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [ -n "${MKT_TOOLS:-}" ]; then TOOLS="$MKT_TOOLS"; elif [ -d /workspace ] && [ -w /workspace ]; then TOOLS=/workspace/.tools; else TOOLS="$HOME/.local/share/hireanything-tools"; fi
mkdir -p "$TOOLS/bin"
log() { echo "[setup] $*" >&2; }
SUDO=""; if [ "$(id -u)" != 0 ]; then if sudo -n true 2>/dev/null; then SUDO="sudo -n"; else SUDO="none"; fi; fi
export PATH="$TOOLS/node/bin:$TOOLS/bin:$PATH" PLAYWRIGHT_BROWSERS_PATH="$TOOLS/ms-playwright"

# 1. Node.js 20 or newer
major=$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)
if [ "$major" -lt 20 ]; then
  case "$(uname -m)" in x86_64) arch=x64 ;; aarch64|arm64) arch=arm64 ;; *) log "Unsupported CPU $(uname -m)"; exit 1 ;; esac
  base=https://nodejs.org/dist/latest-v22.x
  sums=$(curl -fsSL "$base/SHASUMS256.txt")
  file=$(echo "$sums" | grep -o "node-v[0-9.]*-linux-$arch.tar.xz" | head -1)
  log "Installing $file from nodejs.org"
  tmp=$(mktemp -d); curl -fsSL "$base/$file" -o "$tmp/$file"
  (cd "$tmp" && echo "$sums" | grep " $file\$" | sha256sum -c - >&2)
  rm -rf "$TOOLS/node"; mkdir -p "$TOOLS/node"; tar -xJf "$tmp/$file" -C "$TOOLS/node" --strip-components=1; rm -rf "$tmp"
fi
log "Node $(node -v)"

# 2. Packages (node_modules is not kept by computer updates)
if [ ! -d "$REPO/node_modules/playwright-core" ] || [ ! -d "$REPO/node_modules/zod" ]; then
  log "Installing packages"; (cd "$REPO" && npm ci --omit=dev --no-audit --no-fund >&2)
fi

# 3. A Chromium to draw posters and video frames
if ! (cd "$REPO" && node -e "import('./src/agents/x/browser.js').then(m=>m.findBrowser())" >/dev/null 2>&1); then
  log "Installing Chromium (playwright)"
  (cd "$REPO" && npx --no-install playwright-core install chromium >&2)
fi
if [ "$SUDO" != none ] && ! (cd "$REPO" && node -e "
  import('playwright-core').then(async ({chromium}) => { const m = await import('./src/agents/x/browser.js');
  const b = await chromium.launch({ executablePath: m.findBrowser(), args: ['--no-sandbox'] }); await b.close(); })" >/dev/null 2>&1); then
  log "Installing the system libraries Chromium needs"
  (cd "$REPO" && $SUDO env PATH="$PATH" npx --no-install playwright-core install-deps chromium >&2) || log "Could not install them; posters may fail"
fi

# 4. ffmpeg, to turn frames into MP4
if ! command -v ffmpeg >/dev/null; then
  if [ "$SUDO" != none ]; then
    log "Installing ffmpeg with apt"; $SUDO apt-get update -qq >&2 && $SUDO apt-get install -y -qq ffmpeg >&2
  else
    # Static build linked from ffmpeg.org's download page, checked with its published MD5.
    case "$(uname -m)" in x86_64) a=amd64 ;; aarch64|arm64) a=arm64 ;; esac
    url="https://johnvansickle.com/ffmpeg/releases/ffmpeg-release-$a-static.tar.xz"
    log "Installing static ffmpeg"; tmp=$(mktemp -d)
    curl -fsSL "$url" -o "$tmp/ff.tar.xz"; want=$(curl -fsSL "$url.md5" | cut -d' ' -f1)
    [ "$(md5sum "$tmp/ff.tar.xz" | cut -d' ' -f1)" = "$want" ] || { log "ffmpeg download did not match its checksum"; exit 1; }
    tar -xJf "$tmp/ff.tar.xz" -C "$tmp"; cp "$tmp"/ffmpeg-*-static/ffmpeg "$TOOLS/bin/"; rm -rf "$tmp"
  fi
fi
log "$(ffmpeg -version | head -1)"

# 5. Remember the paths for bin/mkt
cat > "$TOOLS/env.sh" <<ENV
export PATH="$TOOLS/node/bin:$TOOLS/bin:\$PATH"
export PLAYWRIGHT_BROWSERS_PATH="$TOOLS/ms-playwright"
ENV
log "Ready. Tools in $TOOLS. Run: $REPO/bin/mkt"
