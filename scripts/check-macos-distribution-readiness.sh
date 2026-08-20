#!/bin/zsh
set -euo pipefail

project_root="${0:A:h:h}"
tauri_config="$project_root/app/src-tauri/tauri.conf.json"
notary_profile="${NOTARYTOOL_PROFILE:-}"

if ! security find-identity -v -p codesigning 2>/dev/null \
  | grep -q 'Developer ID Application'; then
  print -u2 'External macOS release blocked: no Developer ID Application identity is installed.'
  exit 1
fi

if [[ -z "$notary_profile" ]]; then
  print -u2 'External macOS release blocked: NOTARYTOOL_PROFILE is not set.'
  exit 1
fi

if ! xcrun notarytool history --keychain-profile "$notary_profile" >/dev/null 2>&1; then
  print -u2 'External macOS release blocked: the configured notarytool profile is unavailable.'
  exit 1
fi

if grep -q '"signingIdentity"[[:space:]]*:[[:space:]]*"-"' "$tauri_config"; then
  print -u2 'External macOS release blocked: Tauri still uses the ad-hoc signing identity.'
  exit 1
fi

print 'macOS distribution signing and notarization prerequisites are available.'
