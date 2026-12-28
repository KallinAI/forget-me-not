#!/usr/bin/env bash
# The key that the Android app is signed with. A phone takes an update only from whoever has the key of the app that is
# on it. The build signs with the sample key that comes with every new project. Everybody has that one, so anybody could
# make an app that a phone takes for an update of this one. With a key of its own, nobody else can.
#   scripts/app-key.sh make          makes one, once, in ~/.config/forget-me-not (or SIGNING_DIR)
#   scripts/app-key.sh sign FILE     signs an app file with it, which scripts/android-install.sh does by itself
#   scripts/app-key.sh signer FILE   says which key an app file is signed with
# A phone that has the app with the sample key takes the one with this key as an update, and from then on no other.
# That goes for Android 13 and newer. Older ones only know the sample key, and take updates as before.
# The key belongs neither in this repository nor where the app on the server can read it, or whoever breaks in there could
# sign an app with it.
# Keep a copy of the folder. Without it there are no more updates: the app has to come off each phone and be put on anew.
set -euo pipefail
APP="$(cd "$(dirname "$0")/../apps/mobile" && pwd)"
KEYS="${SIGNING_DIR:-$HOME/.config/forget-me-not}"
export JAVA_HOME="${JAVA_HOME:-$(/usr/libexec/java_home -v 17 2>/dev/null || echo /opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home)}"
# apksigner takes the first java there is.
export PATH="$JAVA_HOME/bin:$PATH"
apksigner() { "$(printf '%s\n' "${ANDROID_HOME:-$HOME/Library/Android/sdk}"/build-tools/*/apksigner | sort -V | tail -1)" "$@"; }
# The password of the sample key is public like the key itself.
sample=(--ks-key-alias androiddebugkey --ks-pass pass:android)

case "${1:-}" in
  make)
    if [ -e "$KEYS" ]; then echo "There is a key already, in $KEYS. Nothing was changed."; exit 1; fi
    [ -f "$APP/android/app/debug.keystore" ] || (cd "$APP" && npx expo prebuild --platform android --no-install > /dev/null)
    umask 077
    new="$KEYS.new"
    rm -rf "$new"; mkdir -p "$new"
    openssl rand -hex 24 > "$new/password"
    keytool -genkeypair -keystore "$new/release.keystore" -storetype PKCS12 -storepass:file "$new/password" \
      -alias app -keyalg RSA -keysize 4096 -validity 36500 -dname "CN=Forget Me Not" 2> /dev/null
    # What the sample key signs here says that this key comes after it, and that there is no way back ("rollback"). It has
    # to keep its other rights: without the one for permissions, a phone turns down the update that brings this key.
    cp "$APP/android/app/debug.keystore" "$new/sample.keystore"
    apksigner rotate --out "$new/lineage" --old-signer --ks "$new/sample.keystore" "${sample[@]}" --set-rollback false \
      --new-signer --ks "$new/release.keystore" --ks-key-alias app --ks-pass "file:$new/password"
    mv "$new" "$KEYS"
    echo "The key is in $KEYS. Keep a copy of that folder somewhere safe, like a password manager, and none where the app on the server can read it."
    ;;
  sign)
    if [ -f "$KEYS/release.keystore" ]; then
      apksigner sign --v4-signing-enabled false --lineage "$KEYS/lineage" --ks "$KEYS/sample.keystore" "${sample[@]}" \
        --next-signer --ks "$KEYS/release.keystore" --ks-key-alias app --ks-pass "file:$KEYS/password" "$2"
    else
      echo "This app has the sample key that everybody has. scripts/app-key.sh make gives it one of its own."
    fi
    ;;
  signer) apksigner verify --min-sdk-version 33 --print-certs "$2" | awk '/certificate SHA-256 digest/ && !seen++ { print $NF }' ;;
  *) sed -n '2,/^set /{/^#/s/^# \{0,1\}//p;}' "$0"; exit 2 ;;
esac
