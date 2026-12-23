<#
.SYNOPSIS
  Builds, signs and packages a Top Notch release; with -Publish, creates the GitHub release.

.DESCRIPTION
  The version comes from src-tauri/tauri.conf.json. Output goes to release/<version>/:

    TopNotch-Setup-<version>.exe   installer (also what auto-update downloads)
    TopNotch-<version>-win-x64.zip portable app (TopNotch\TopNotch.exe)
    latest.json                    tells installed apps about this version (auto-update)
    SHA256SUMS.txt                 checksums of the installer and the zip

  Signing key: TAURI_SIGNING_PRIVATE_KEY (a path or the key itself), otherwise
  %USERPROFILE%\.tauri\top-notch.key. Its password comes from
  TAURI_SIGNING_PRIVATE_KEY_PASSWORD, otherwise you are asked for it.

.PARAMETER Notes
  Markdown file with the release notes (required with -Publish).

.PARAMETER Summary
  One line shown to users by auto-update. Defaults to "Top Notch <version>".

.PARAMETER Publish
  Create the GitHub release v<version> with the files above. Stops before
  building unless what would be built is exactly what the tag v<version> on
  GitHub shows (nothing uncommitted, same version everywhere) and the tests pass.

.EXAMPLE
  pnpm release
  pnpm release -Notes release\<version>-notes.md -Summary "Faster startup" -Publish
#>
[CmdletBinding()]
param(
  [string]$Notes,
  [string]$Summary,
  [switch]$Publish
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$repo = "sengsinthan/top-notch"

$config = Get-Content (Join-Path $root "src-tauri\tauri.conf.json") -Raw | ConvertFrom-Json
$version = $config.version
if (-not $Summary) { $Summary = "Top Notch $version" }
if ($Publish -and -not $Notes) { throw "-Publish needs -Notes <release notes file>." }
Write-Host "Releasing Top Notch $version" -ForegroundColor Cyan

# Fail before the long build, not after it.
if ($Publish) {
  if (-not (Test-Path $Notes)) { throw "Notes file not found: $Notes" }
  # Through cmd: in Windows PowerShell, gh's "release not found" on stderr
  # would otherwise stop the script (ErrorActionPreference = Stop).
  cmd /c "gh release view v$version --repo $repo >nul 2>&1"
  if ($LASTEXITCODE -eq 0) {
    throw "Release v$version is already published. To release again, use a new version number (see RELEASING.md)."
  }

  # The same version everywhere (cargo test --locked below covers Cargo.lock).
  $package = (Get-Content (Join-Path $root "package.json") -Raw | ConvertFrom-Json).version
  $cargo = [regex]::Match((Get-Content (Join-Path $root "src-tauri\Cargo.toml") -Raw), '(?m)^version\s*=\s*"([^"]+)"').Groups[1].Value
  if ($package -ne $version -or $cargo -ne $version) {
    throw "Versions differ: tauri.conf.json $version, package.json $package, Cargo.toml $cargo. Set the same one in all three."
  }

  # Every installed copy will trust this build: it must be the code the tag shows.
  $changes = git -C $root status --porcelain
  if ($LASTEXITCODE -ne 0) { throw "git status failed." }
  if ($changes) { throw "There are uncommitted changes. Commit or undo them first:`n$($changes -join "`n")" }
  $head = git -C $root rev-parse HEAD
  if ($LASTEXITCODE -ne 0) { throw "git rev-parse failed." }
  $refs = @(git -C $root ls-remote origin "refs/tags/v$version" "refs/tags/v$version^{}")
  if ($LASTEXITCODE -ne 0) { throw "Couldn't read the tags on GitHub." }
  if (-not $refs) { throw "Tag v$version isn't on GitHub yet: push it first (git push origin v$version)." }
  # An annotated tag has a second line, ending in ^{}, with the commit it points to.
  $tagged = ($refs[-1] -split "\s+")[0]
  if ($tagged -ne $head) {
    throw "Tag v$version on GitHub is commit $($tagged.Substring(0, 7)), but this is $($head.Substring(0, 7)). Switch to the tagged commit (git switch --detach v$version)."
  }

  # Before the signing key is loaded below: the tests have no use for it.
  Write-Host "Running the checks..." -ForegroundColor Cyan
  Push-Location $root
  try {
    pnpm typecheck
    if ($LASTEXITCODE -ne 0) { throw "Type check failed." }
    pnpm test
    if ($LASTEXITCODE -ne 0) { throw "UI tests failed." }
    cargo test --locked --manifest-path src-tauri\Cargo.toml
    if ($LASTEXITCODE -ne 0) { throw "Rust tests failed (or Cargo.lock needs updating: see RELEASING.md, step 3)." }
  } finally {
    Pop-Location
  }
}

# --- Signing key --------------------------------------------------------------
if (-not $env:TAURI_SIGNING_PRIVATE_KEY) {
  $keyPath = Join-Path $env:USERPROFILE ".tauri\top-notch.key"
  if (-not (Test-Path $keyPath)) {
    throw "No signing key: set TAURI_SIGNING_PRIVATE_KEY or create $keyPath (see README, Releasing)."
  }
  $env:TAURI_SIGNING_PRIVATE_KEY = $keyPath
}
$askedForPassword = $false
if ($null -eq $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD) {
  $secure = Read-Host "Signing key password" -AsSecureString
  $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringAuto(
    [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
  $askedForPassword = $true
}

try {
  # --- Build ----------------------------------------------------------------
  Push-Location $root
  try {
    pnpm app:build
    if ($LASTEXITCODE -ne 0) { throw "Build failed." }
  } finally {
    Pop-Location
  }
} finally {
  # Don't leave the password in this shell.
  if ($askedForPassword) { Remove-Item Env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD }
}

# --- Package ------------------------------------------------------------------
$target = Join-Path $root "src-tauri\target\release"
$setupBuilt = Join-Path $target "bundle\nsis\Top Notch_${version}_x64-setup.exe"
$signature = "$setupBuilt.sig"
foreach ($f in $setupBuilt, $signature) {
  if (-not (Test-Path $f)) { throw "Missing build output: $f" }
}

$out = Join-Path $root "release\$version"
if (Test-Path $out) { Remove-Item -Recurse -Force $out }
New-Item -ItemType Directory -Force (Join-Path $out "stage\TopNotch") | Out-Null

$setupName = "TopNotch-Setup-$version.exe"
$zipName = "TopNotch-$version-win-x64.zip"
Copy-Item $setupBuilt (Join-Path $out $setupName)
Copy-Item (Join-Path $target "top-notch.exe") (Join-Path $out "stage\TopNotch\TopNotch.exe")
Compress-Archive -Path (Join-Path $out "stage\TopNotch") -DestinationPath (Join-Path $out $zipName)
Remove-Item -Recurse -Force (Join-Path $out "stage")

$latest = [ordered]@{
  version   = $version
  notes     = $Summary
  pub_date  = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
  platforms = [ordered]@{
    "windows-x86_64" = [ordered]@{
      signature = (Get-Content $signature -Raw).Trim()
      url       = "https://github.com/$repo/releases/download/v$version/$setupName"
    }
  }
}
$utf8 = New-Object System.Text.UTF8Encoding $false
[IO.File]::WriteAllText((Join-Path $out "latest.json"), ($latest | ConvertTo-Json -Depth 5), $utf8)

$sums = foreach ($f in $setupName, $zipName) {
  "{0}  {1}" -f (Get-FileHash (Join-Path $out $f) -Algorithm SHA256).Hash.ToLower(), $f
}
[IO.File]::WriteAllText((Join-Path $out "SHA256SUMS.txt"), ($sums -join "`n") + "`n", $utf8)

Write-Host "Packaged in $out" -ForegroundColor Green
Get-ChildItem $out | Format-Table Name, Length -AutoSize | Out-Host

# --- Publish ------------------------------------------------------------------
if ($Publish) {
  $tag = "v$version"
  gh release create $tag --repo $repo --title "Top Notch $version" --notes-file $Notes --verify-tag `
    (Join-Path $out $setupName) (Join-Path $out $zipName) (Join-Path $out "SHA256SUMS.txt") (Join-Path $out "latest.json")
  if ($LASTEXITCODE -ne 0) { throw "gh release create failed." }
  Write-Host "Published https://github.com/$repo/releases/tag/$tag" -ForegroundColor Green
}
