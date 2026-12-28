<#
.SYNOPSIS
  Releases a new version of Top Notch: steps 1 to 6 of RELEASING.md in one go, and part of 7.

.DESCRIPTION
  Run it on main. The first time, it writes a draft of the release notes
  (release\<version>-notes.md) from the last release's, and stops. Fill it in,
  and run it again:

    1. Checks that main is clean and up to date, that the version is new, that
       the signing key and the GitHub login are there, and that the notes have
       the same structure as the last release's on GitHub.
    2. Runs the type check and all the tests.
    3. Shows what will be released, and asks. Until then, nothing has changed.
    4. Sets the version, commits "Release <version>", tags it, and pushes both.
    5. Hands over to release.ps1, which asks for the key's password, builds,
       signs and publishes.
    6. Checks that installed copies are now offered the new version.

.PARAMETER Version
  The new version, like 1.14.0.

.PARAMETER Summary
  One line shown to users by auto-update.

.EXAMPLE
  pnpm app:deploy 1.14.0 -Summary "Plugins, and widgets in the open notch"
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory)][string]$Version,
  [Parameter(Mandatory)][string]$Summary
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$repo = "sengsinthan/top-notch"
$tag = "v$Version"
$notes = "release\$Version-notes.md"

# Windows PowerShell doesn't stop by itself when a program fails.
function Invoke-Checked([string]$What, [scriptblock]$Run) {
  & $Run
  if ($LASTEXITCODE -ne 0) { throw "$What failed." }
}

# The version is the first one in each file. Written back as it was: UTF-8 without a BOM, same line ends.
function Set-Version([string]$File, [string]$Pattern) {
  $path = Join-Path $root $File
  $text = ([regex]$Pattern).Replace([IO.File]::ReadAllText($path), "`${1}$Version`${2}", 1)
  [IO.File]::WriteAllText($path, $text, (New-Object System.Text.UTF8Encoding $false))
}

# What the notes of every release have in common, in order: how they open, the headings, and the files.
function Get-Structure([string]$Text, [string]$Of) {
  $pattern = '^\*\*Top Notch <version>\*\*|^## .+|^\| \**`[^`]+`|^\*\*Requirements:\*\*|Get-FileHash \S+'
  $Text.Replace($Of, "<version>") -split "\r?\n" | Select-String -Pattern $pattern | ForEach-Object { $_.Matches[0].Value.Trim() }
}

Push-Location $root
# What gh prints is UTF-8, which Windows PowerShell doesn't expect.
$encoding = [Console]::OutputEncoding
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
try {
  # --- 1. Ready? --------------------------------------------------------------
  if ($Version -notmatch '^\d+\.\d+\.\d+$') { throw "The version must look like 1.14.0, not $Version." }
  $current = (Get-Content "src-tauri\tauri.conf.json" -Raw | ConvertFrom-Json).version
  if ([version]$Version -le [version]$current) { throw "$Version isn't higher than $current, so installed copies wouldn't see it as an update." }

  $branch = Invoke-Checked "git branch" { git branch --show-current }
  if ($branch -ne "main") { throw "This is the branch $branch. Releases are made from main: merge it, then git switch main." }
  $changes = Invoke-Checked "git status" { git status --porcelain }
  if ($changes) { throw "There are uncommitted changes. Commit or undo them first:`n$($changes -join "`n")" }
  Invoke-Checked "git fetch" { git fetch --quiet --tags origin main }
  $behind = Invoke-Checked "git rev-list" { git rev-list --count HEAD..origin/main }
  if ($behind -ne "0") { throw "GitHub's main has $behind newer commits: git pull first." }
  $used = Invoke-Checked "git tag" { git tag --list $tag; git ls-remote origin "refs/tags/$tag" }
  if ($used) { throw "$tag has been used already. Pick a new version number." }

  if (-not $env:TAURI_SIGNING_PRIVATE_KEY -and -not (Test-Path (Join-Path $env:USERPROFILE ".tauri\top-notch.key"))) {
    throw "No signing key (RELEASING.md, `"The signing key`")."
  }
  # Through cmd, as in release.ps1: what gh says on stderr would stop the script.
  cmd /c "gh auth status >nul 2>&1"
  if ($LASTEXITCODE -ne 0) { throw "Not logged in to GitHub: gh auth login" }

  # The last one that was published: not always the version in the code.
  $last = Invoke-Checked "gh release view" { gh release view --repo $repo --json tagName,body } | ConvertFrom-Json
  $published = $last.tagName.TrimStart("v")
  if (-not (Test-Path $notes)) {
    $draft = $last.body.Replace("`r`n", "`n").Replace($published, $Version).TrimEnd() + "`n"
    $draft = $draft -replace '(?s)^.*?(?= If you have 1\.3\.0 or later)', "**Top Notch $Version** TODO: in one sentence, what this version is about."
    $draft = $draft -replace "(?s)(?<=## What's new\n\n).*?(?=## Download)", "- **TODO:** what people will notice, in plain words.`n`n"
    New-Item -ItemType Directory -Force "release" | Out-Null
    [IO.File]::WriteAllText((Join-Path $root $notes), $draft, (New-Object System.Text.UTF8Encoding $false))
    Write-Host "Wrote a draft of the release notes, from those of $published`: $notes" -ForegroundColor Green
    Write-Host "Fill in each TODO, go through the known limitations, and run this again. New since $published`:"
    Invoke-Checked "git log" { git --no-pager log --oneline "$($last.tagName)..HEAD" }
    return
  }
  $text = [IO.File]::ReadAllText((Join-Path $root $notes))
  if ($text -cmatch "TODO") { throw "$notes still has a TODO in it." }
  $want = @(Get-Structure $last.body $published)
  $have = @(Get-Structure $text $Version)
  if (($have -join "`n") -cne ($want -join "`n")) {
    $missing = @($want | Where-Object { $have -cnotcontains $_ })
    $extra = @($have | Where-Object { $want -cnotcontains $_ })
    $what = @(if ($missing) { "missing: $($missing -join ", ")" }; if ($extra) { "not in those: $($extra -join ", ")" }; if (-not $missing -and -not $extra) { "the order differs, or something is there twice" })
    throw "$notes doesn't have the structure of $published's on GitHub:`n  $($what -join "`n  ")".Replace("<version>", $Version)
  }

  # --- 2. Checks --------------------------------------------------------------
  Write-Host "Running the checks..." -ForegroundColor Cyan
  Invoke-Checked "The type check" { pnpm typecheck }
  Invoke-Checked "The UI tests" { pnpm test }
  Invoke-Checked "The Rust tests" { pnpm test:rust }
  Invoke-Checked "The sandbox tests" { pnpm test:sandbox }

  # --- 3. Sure? ---------------------------------------------------------------
  Write-Host "`nTop Notch $published -> $Version" -ForegroundColor Cyan
  Write-Host "Summary: $Summary"
  Write-Host "Notes:   $notes"
  Invoke-Checked "git log" { git --no-pager log --oneline "$($last.tagName)..HEAD" }
  Write-Host "`nEvery installed copy will be offered this update, and $Version can't be used again." -ForegroundColor Yellow
  if ((Read-Host "Type $Version to release it") -ne $Version) {
    Write-Host "Stopped. Nothing was changed."
    return
  }

  # --- 4. Version, commit, tag, push ------------------------------------------
  $files = "package.json", "src-tauri/Cargo.lock", "src-tauri/Cargo.toml", "src-tauri/tauri.conf.json"
  try {
    Set-Version "package.json" '("version"\s*:\s*")[^"]+(")'
    Set-Version "src-tauri\tauri.conf.json" '("version"\s*:\s*")[^"]+(")'
    Set-Version "src-tauri\Cargo.toml" '(?m)^(version\s*=\s*")[^"]+(")'
    Invoke-Checked "cargo check" { cargo check --manifest-path src-tauri\Cargo.toml } # updates Cargo.lock
    $changed = Invoke-Checked "git status" { git status --porcelain } | ForEach-Object { $_.Substring(3) } | Sort-Object
    if (($changed -join " ") -ne ($files -join " ")) { throw "Expected changes in $($files -join ", "), but got: $($changed -join ", ")" }
    Invoke-Checked "git commit" { git commit --quiet -m "Release $Version" -- $files }
  } catch {
    # There was nothing uncommitted before, so this only undoes the version.
    git restore --staged --worktree -- $files
    throw
  }
  Invoke-Checked "git tag" { git tag $tag }
  # Both or neither.
  git push --atomic origin main $tag
  if ($LASTEXITCODE -ne 0) {
    throw "git push failed, so nothing is on GitHub yet. The commit and the tag are made: run git push --atomic origin main $tag, then`n  pnpm release -Notes $notes -Summary `"$Summary`" -Publish"
  }

  # --- 5. Build, sign, publish ------------------------------------------------
  try {
    & (Join-Path $PSScriptRoot "release.ps1") -Notes $notes -Summary $Summary -Publish
  } catch {
    Write-Host "$tag is on GitHub, but not published, so nobody is offered it yet. Once this is fixed, go on with:" -ForegroundColor Yellow
    Write-Host "  pnpm release -Notes $notes -Summary `"$Summary`" -Publish"
    throw
  }

  # --- 6. Did it work? --------------------------------------------------------
  $url = "https://github.com/$repo/releases/latest/download/latest.json"
  $offered = $null
  for ($i = 0; $i -lt 6 -and $offered -ne $Version; $i++) {
    if ($i) { Start-Sleep -Seconds 5 }
    try { $offered = (Invoke-RestMethod $url -Headers @{ "Cache-Control" = "no-cache" }).version } catch { $offered = "nothing ($($_.Exception.Message))" }
  }
  if ($offered -ne $Version) { throw "Published, but installed copies are offered $offered. Look at $url and RELEASING.md, step 7." }
  Write-Host "Installed copies are now offered $Version. Last, try the update on one (RELEASING.md, step 7.3)." -ForegroundColor Green
} finally {
  [Console]::OutputEncoding = $encoding
  Pop-Location
}
