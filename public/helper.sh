#!/bin/sh
# Installs Nudgepin on a Mac and keeps it up to date.
# It ships inside the extension, so each update also updates this helper.
#
# Usage: sh helper.sh [install | update | uninstall]
set -eu

RELEASES=${NUDGEPIN_RELEASES_URL:-https://github.com/jd-solanki/nudgepin/releases}
DIR="$HOME/Library/Application Support/Nudgepin"
EXTENSION="$DIR/extension"
LABEL=io.github.jd-solanki.nudgepin
AGENT="$HOME/Library/LaunchAgents/$LABEL.plist"
SIX_HOURS=21600

fail() {
  echo "Nudgepin: $1" >&2
  exit 1
}

version_in() {
  sed -n 's/.*"version":"\([^"]*\)".*/\1/p' "$1/manifest.json" 2>/dev/null || true
}

update() {
  latest_url=$(curl -fsSL --retry 2 -o /dev/null -w '%{url_effective}' "$RELEASES/latest") || fail 'could not reach GitHub.'
  version=${latest_url##*/v}
  case $version in
    '' | *[!0-9.]*) fail "found no release at $latest_url." ;;
  esac
  [ "$version" != "$(version_in "$EXTENSION")" ] || return 0

  mkdir -p "$DIR"
  # Next to the extension, so that the swap below is a rename and Chrome never sees half a version.
  work=$(mktemp -d "$DIR/update.XXXXXX")
  trap 'rm -rf "$work"' EXIT
  curl -fsSL --retry 2 -o "$work/nudgepin.zip" "$RELEASES/download/v$version/nudgepin-$version-chrome.zip" || fail "could not download version $version."
  unzip -q "$work/nudgepin.zip" -d "$work/extension" || fail "could not unzip version $version."
  [ "$(version_in "$work/extension")" = "$version" ] || fail "the download is not version $version."

  if [ -d "$EXTENSION" ]; then
    mv "$EXTENSION" "$work/old"
  fi
  if ! mv "$work/extension" "$EXTENSION"; then
    [ ! -d "$work/old" ] || mv "$work/old" "$EXTENSION"
    fail "could not put version $version in place."
  fi
}

stop_agent() {
  launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
}

start_agent() {
  mkdir -p "$(dirname "$AGENT")"
  cat > "$AGENT" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/sh</string>
    <string>$EXTENSION/helper.sh</string>
    <string>update</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>StartInterval</key><integer>$SIX_HOURS</integer>
  <key>ProcessType</key><string>Background</string>
</dict>
</plist>
PLIST
  stop_agent
  launchctl bootstrap "gui/$(id -u)" "$AGENT" || fail 'could not start the automatic updates. Run the install command again.'
}

install() {
  update
  start_agent
  printf %s "$EXTENSION" | pbcopy
  cat <<STEPS

Nudgepin $(version_in "$EXTENSION") is on your Mac, and it keeps itself up to date.
Add it to Chrome. You do this only once:

  1. Open chrome://extensions and turn on Developer mode. Leave it on.
  2. Click "Load unpacked".
  3. Press Cmd+Shift+G, then Cmd+V, then Enter. The folder is on your clipboard:
     $EXTENSION
  4. Click "Select".

STEPS
}

uninstall() {
  stop_agent
  rm -f "$AGENT"
  rm -rf "$DIR"
  echo 'Nudgepin is gone from your Mac. Now remove its card in chrome://extensions.'
}

# In a function, so that a download that stops halfway runs nothing.
main() {
  [ "$(uname)" = Darwin ] || fail 'this helper works only on a Mac. See the README for other computers.'
  case ${1:-install} in
    install) install ;;
    update) update ;;
    uninstall) uninstall ;;
    *) fail "unknown command: $1" ;;
  esac
}

main "$@"
