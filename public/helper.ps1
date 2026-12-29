# Installs Nudgepin on Windows and keeps it up to date. helper.sh does the same on a Mac and on Linux.
# It ships inside the extension, so each update also updates this helper.
#
# Usage: helper.ps1 [install | update | uninstall]

# In a block, because "irm ... | iex" runs in the user's own session and must not change its settings.
& {
  param([string]$Command = 'install')
  $ErrorActionPreference = 'Stop'

  $Releases = if ($env:NUDGEPIN_RELEASES_URL) { $env:NUDGEPIN_RELEASES_URL } else { 'https://github.com/jd-solanki/nudgepin/releases' }
  $Dir = Join-Path $env:LOCALAPPDATA 'Nudgepin'
  $Extension = Join-Path $Dir 'extension'
  $TaskName = 'Nudgepin update'
  # Full paths, because other tools with these names, such as those of Git, can come first.
  $Curl = Join-Path $env:SystemRoot 'System32\curl.exe'
  $Tar = Join-Path $env:SystemRoot 'System32\tar.exe'
  # With time limits, because a check that hangs would keep every later one from starting.
  $CurlOptions = '-fsSL', '--retry', '2', '--connect-timeout', '20', '--max-time', '300'

  function Get-VersionIn([string]$Folder) {
    $manifest = Join-Path $Folder 'manifest.json'
    if (Test-Path $manifest) { (Get-Content -Raw $manifest | ConvertFrom-Json).version }
  }

  function Update-Nudgepin {
    $latestUrl = & $Curl @CurlOptions -o NUL -w '%{url_effective}' "$Releases/latest"
    if ($LASTEXITCODE) { throw 'Nudgepin: could not reach GitHub.' }
    if ($latestUrl -notmatch '/v([0-9.]+)$') { throw "Nudgepin: found no release at $latestUrl." }
    $version = $Matches[1]
    if ($version -eq (Get-VersionIn $Extension)) { return }

    # Next to the extension, so that the swap below is a rename and Chrome never sees half a version.
    $work = Join-Path $Dir "update.$PID"
    New-Item -ItemType Directory -Force $work | Out-Null
    try {
      & $Curl @CurlOptions -o "$work\nudgepin.zip" "$Releases/download/v$version/nudgepin-$version-chrome.zip"
      if ($LASTEXITCODE) { throw "Nudgepin: could not download version $version." }
      New-Item -ItemType Directory "$work\extension" | Out-Null
      & $Tar -xf "$work\nudgepin.zip" -C "$work\extension"
      if ($LASTEXITCODE) { throw "Nudgepin: could not unzip version $version." }
      if ((Get-VersionIn "$work\extension") -ne $version) { throw "Nudgepin: the download is not version $version." }

      # Not Move-Item: when a file is in use, it can move only a part of the folder.
      if (Test-Path $Extension) { [IO.Directory]::Move($Extension, "$work\old") }
      try {
        [IO.Directory]::Move("$work\extension", $Extension)
      }
      catch {
        if (Test-Path "$work\old") { [IO.Directory]::Move("$work\old", $Extension) }
        throw "Nudgepin: could not put version $version in place."
      }
    }
    finally {
      Remove-Item -Recurse -Force $work
    }
  }

  function Start-Updates {
    $powershell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
    $action = New-ScheduledTaskAction -Execute $powershell -Argument "-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$Extension\helper.ps1`" update"
    # Not at logon: that trigger needs an administrator. StartWhenAvailable runs a check that was missed while the computer was off.
    $trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddHours(6) -RepetitionInterval (New-TimeSpan -Hours 6)
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 10)
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null
  }

  function Install-Nudgepin {
    Update-Nudgepin
    Start-Updates
    Set-Clipboard $Extension
    Write-Output @"

Nudgepin $(Get-VersionIn $Extension) is on your computer, and it keeps itself up to date.
Add it to Chrome. You do this only once:

  1. Open chrome://extensions and turn on Developer mode. Leave it on.
  2. Click "Load unpacked".
  3. Click the "Folder" box and press Ctrl+V. This folder is on your clipboard:
     $Extension
  4. Click "Select Folder".

"@
  }

  function Uninstall-Nudgepin {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    if (Test-Path $Dir) { Remove-Item -Recurse -Force $Dir }
    Write-Output 'Nudgepin is gone from your computer. Now remove its card in chrome://extensions.'
  }

  switch ($Command) {
    'install' { Install-Nudgepin }
    'update' { Update-Nudgepin }
    'uninstall' { Uninstall-Nudgepin }
    default { throw "Nudgepin: unknown command: $Command" }
  }
} @args
