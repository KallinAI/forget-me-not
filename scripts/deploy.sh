#!/usr/bin/env bash
# Sends the current code to the media server, takes a backup there, and restarts the stack.
#   scripts/deploy.sh            server and, if built, the browser app and the Android app file
# The browser app is whatever is in apps/mobile/dist (make it with: pnpm --filter @forget-me-not/mobile build:web).
# The Android app file is whatever scripts/android-install.sh --build last produced.
set -euo pipefail
cd "$(dirname "$0")/.."

HOST="${LOG_HOST:-media-server}"
# The folder there still has the name the app had when it was set up.
DIR="clio"
APK=apps/mobile/build/forget-me-not.apk

# A phone takes an update only when it has the key of the app that is on it, and would be offered one with another key all the same.
signer() { sed -nE 's/.*"signer":"([0-9a-f]+)".*/\1/p'; }
if [ -f "$APK" ]; then
  there="$(ssh "$HOST" "cat ~/$DIR/web/forget-me-not.json 2>/dev/null || true" | signer)"
  if [ -n "$there" ] && [ "$there" != "$(signer < "${APK%.apk}.json")" ]; then
    echo "Nothing was sent. The Android app in $APK is signed with another key than the one on the server, so phones would turn it down."
    echo "Build it where that key is (see scripts/app-key.sh), or delete the file to deploy without it."
    exit 1
  fi
fi

ssh "$HOST" "mkdir -p ~/$DIR/src ~/$DIR/web"

rsync -az --delete \
  --exclude='node_modules/' --exclude='dist/' --exclude='.expo/' \
  --include='/package.json' --include='/pnpm-lock.yaml' --include='/pnpm-workspace.yaml' \
  --include='/tsconfig.base.json' --include='/.dockerignore' \
  --include='/packages/***' --include='/apps/' --include='/apps/server/***' \
  --include='/apps/mobile/' --include='/apps/mobile/package.json' --include='/deploy/***' \
  --exclude='*' \
  ./ "$HOST:$DIR/src/"

rsync -az deploy/compose.yaml deploy/compose.proxy.yaml deploy/compose.model.yaml deploy/compose.shares.yaml deploy/shares.Caddyfile deploy/backup.sh deploy/restore-test.sh deploy/server-init.sh deploy/speech.py deploy/speech-model.mjs deploy/set-mail.py deploy/set-setting.py deploy/set-secret.py "$HOST:$DIR/"

# The speech service keeps its model here, and shared pages are put there. Made by us so they are not created as root.
ssh "$HOST" "cd ~/$DIR && data=\"\$(grep -E '^DATA_DIR=' .env | tail -1 | cut -d= -f2-)\" && mkdir -p \"\$data/models\" \"\$data/shares/pages\""

if [ -f apps/mobile/dist/index.html ]; then
  rsync -az --delete --exclude='/forget-me-not.apk' --exclude='/forget-me-not.json' apps/mobile/dist/ "$HOST:$DIR/web/"
  echo "browser app sent"
else
  echo "no browser build in apps/mobile/dist; skipped"
fi

# The Android app file, so the phone can download and install it from the server. Which one it is comes
# last, since from then on the app on a phone offers it as an update.
if [ -f "$APK" ]; then
  rsync -az "$APK" "$HOST:$DIR/web/forget-me-not.apk"
  if [ -f "${APK%.apk}.json" ]; then rsync -az "${APK%.apk}.json" "$HOST:$DIR/web/forget-me-not.json"; fi
  echo "Android app sent"
fi

# There is a real log in there. A backup goes first, because a new version may change the database when it starts.
# On a server without a stack yet there is nothing to back up.
ssh "$HOST" "cd ~/$DIR && if docker compose ps --status running --services 2>/dev/null | grep -qx backup; then docker compose exec -T backup /bin/bash /backup.sh once; else echo 'nothing is running yet, so no backup'; fi"

ssh "$HOST" "cd ~/$DIR && docker compose up -d --build --remove-orphans 2>&1 | tail -15 && docker compose ps --format 'table {{.Service}}\t{{.Status}}'"

# Each of these goes by a file of ours that may have changed, and reads it only when it starts.
ssh "$HOST" "cd ~/$DIR && for one in shares backup whisper; do if docker compose ps --services 2>/dev/null | grep -qx \$one; then docker compose restart \$one 2>&1 | tail -1; fi; done"

# Voice notes need the speech model. Downloaded once; a quick check after that.
ssh "$HOST" "cd ~/$DIR && docker compose exec -T app node --input-type=module - < speech-model.mjs"
