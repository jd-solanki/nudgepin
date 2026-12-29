#!/bin/sh
# Installs Nudgepin on a Mac or on Linux and keeps it up to date. helper.ps1 does the same on Windows.
# It ships inside the extension, so each update also updates this helper.
#
# Usage: sh helper.sh [install | update | uninstall]
set -eu

RELEASES=${NUDGEPIN_RELEASES_URL:-https://github.com/jd-solanki/nudgepin/releases}

fail() {
  echo "Nudgepin: $1" >&2
  exit 1
}

version_in() {
  sed -n 's/.*"version":"\([^"]*\)".*/\1/p' "$1/manifest.json" 2>/dev/null || true
}

# With time limits, because a check that hangs would keep every later one from starting.
get() {
  curl -fsSL --retry 2 --connect-timeout 20 --max-time 300 "$@"
}

update() {
  latest_url=$(get -o /dev/null -w '%{url_effective}' "$RELEASES/latest") || fail 'could not reach GitHub.'
  version=${latest_url##*/v}
  case $version in
    '' | *[!0-9.]*) fail "found no release at $latest_url." ;;
  esac
  [ "$version" != "$(version_in "$EXTENSION")" ] || return 0

  mkdir -p "$DIR"
  # Next to the extension, so that the swap below is a rename and Chrome never sees half a version.
  work=$(mktemp -d "$DIR/update.XXXXXX")
  trap 'rm -rf "$work"' EXIT
  get -o "$work/nudgepin.zip" "$RELEASES/download/v$version/nudgepin-$version-chrome.zip" || fail "could not download version $version."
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

# --- Mac: launchd ---

LABEL=io.github.jd-solanki.nudgepin

mac_setup() {
  DIR="$HOME/Library/Application Support/Nudgepin"
  AGENT="$HOME/Library/LaunchAgents/$LABEL.plist"
}

mac_start_updates() {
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
  <key>StartInterval</key><integer>21600</integer>
  <key>ProcessType</key><string>Background</string>
</dict>
</plist>
PLIST
  launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
  launchctl bootstrap "gui/$(id -u)" "$AGENT"
}

mac_stop_updates() {
  launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
  rm -f "$AGENT"
}

mac_paste_steps() {
  printf %s "$EXTENSION" | pbcopy
  echo '  3. Press Cmd+Shift+G, then Cmd+V, then Enter. This folder is on your clipboard:'
}

# --- Linux: systemd ---

linux_setup() {
  DIR="${XDG_DATA_HOME:-$HOME/.local/share}/nudgepin"
  UNITS="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
}

linux_start_updates() {
  mkdir -p "$UNITS"
  cat > "$UNITS/nudgepin.service" <<UNIT
[Unit]
Description=Update Nudgepin

[Service]
Type=oneshot
ExecStart=/bin/sh "$EXTENSION/helper.sh" update
UNIT
  # Persistent runs a check that was missed while the computer was off.
  cat > "$UNITS/nudgepin.timer" <<UNIT
[Unit]
Description=Look for a new version of Nudgepin

[Timer]
OnCalendar=00/6:00
RandomizedDelaySec=30min
Persistent=true

[Install]
WantedBy=timers.target
UNIT
  systemctl --user daemon-reload && systemctl --user enable --now nudgepin.timer
}

linux_stop_updates() {
  systemctl --user disable --now nudgepin.timer 2>/dev/null || true
  rm -f "$UNITS/nudgepin.service" "$UNITS/nudgepin.timer"
  systemctl --user daemon-reload 2>/dev/null || true
}

linux_paste_steps() {
  echo '  3. Press Ctrl+L, paste this folder, then press Enter:'
}

# --- Commands ---

install() {
  update
  "${OS}_start_updates" || fail 'is installed, but could not start the automatic updates. Run the install command again.'
  cat <<STEPS

Nudgepin $(version_in "$EXTENSION") is on your computer, and it keeps itself up to date.
Add it to Chrome. You do this only once:

  1. Open chrome://extensions and turn on Developer mode. Leave it on.
  2. Click "Load unpacked".
$("${OS}_paste_steps")
     $EXTENSION
  4. Select the folder.

STEPS
}

uninstall() {
  "${OS}_stop_updates"
  rm -rf "$DIR"
  echo 'Nudgepin is gone from your computer. Now remove its card in chrome://extensions.'
}

# In a function, so that a download that stops halfway runs nothing.
main() {
  case $(uname) in
    Darwin) OS=mac ;;
    Linux) OS=linux ;;
    *) fail 'this helper works on a Mac and on Linux. For Windows, see the README.' ;;
  esac
  for tool in curl unzip; do
    command -v $tool >/dev/null || fail "needs $tool. Install it, then run this command again."
  done
  "${OS}_setup"
  EXTENSION="$DIR/extension"

  case ${1:-install} in
    install) install ;;
    update) update ;;
    uninstall) uninstall ;;
    *) fail "unknown command: $1" ;;
  esac
}

main "$@"
