# Releasing Top Notch

A step-by-step checklist. You don't need to remember any of this: follow it
from the top each time.

## What a release is

A GitHub release named **Top Notch x.y.z**, tagged `vx.y.z`, with four files:

| File | Who uses it |
|---|---|
| `TopNotch-Setup-x.y.z.exe` | People installing Top Notch, and installed copies updating themselves |
| `TopNotch-x.y.z-win-x64.zip` | People who don't want to install (`TopNotch\TopNotch.exe` inside) |
| `SHA256SUMS.txt` | People checking their download |
| `latest.json` | Installed copies of Top Notch: it tells them a new version exists |

Installed copies (1.3.0 and later) check
`https://github.com/sengsinthan/top-notch/releases/latest/download/latest.json`
at startup, every 6 hours and when Settings opens. **Publishing the release is
what makes the update appear for everyone.** There is no separate switch.
Portable copies see it too, but offer the release page instead of installing it.

## The signing key (already set up)

Every update must be signed with the project's key, or installed copies refuse
to install it.

| What | Where |
|---|---|
| Private key | `%USERPROFILE%\.tauri\top-notch.key` (created 19 Dec 2026) |
| Its password | Only in your password manager |
| Public key | `src-tauri/tauri.conf.json` → `plugins.updater.pubkey` (committed) |

Rules:

- **Back up both the key file and the password** (password manager, plus a
  second copy). If either is lost, installed copies can never auto-update
  again: everyone would have to reinstall by hand.
- **Never commit the key file, paste it anywhere, or share the password.**
  Anyone who has both can push an "update" to every user.
- **Never change `pubkey`** in `tauri.conf.json`. A new key means installed
  copies reject every future update.
- This key is *not* Windows code signing. The installer still shows the
  SmartScreen "unknown publisher" warning on first install.

On a new PC: copy `top-notch.key` back to `%USERPROFILE%\.tauri\`, and make
sure `gh auth status` shows you're logged in to GitHub.

## Every release

**The short way:** on `main`, one command does steps 1 to 6 below.

```powershell
pnpm app:deploy 1.3.1 -Summary "Your one-line summary"
```

The first time, it only writes a draft of the release notes (step 5), with the
structure of the last release's. Fill it in, and run the same command again. It
stops if anything is wrong, and asks before it changes or publishes anything.
Then do step 7.

The steps, to do it by hand or to see what the command does:

### 1. Check `main` is ready

```powershell
git switch main
git pull
git status            # must say "nothing to commit, working tree clean"
pnpm typecheck
pnpm test
pnpm test:rust
pnpm test:sandbox
```

All must pass. Fix anything that fails before going on.

### 2. Pick the version number

Current version: see `"version"` in `package.json`.

| Change | Bump | Example |
|---|---|---|
| Only fixes | last number | 1.3.0 → 1.3.1 |
| New features | middle number | 1.3.1 → 1.4.0 |
| Big, incompatible change | first number | 1.4.0 → 2.0.0 |

A version can only be used once, and must be higher than the last one, or
installed copies won't see it as an update.

### 3. Set the version in three files

Change the version (e.g. `1.3.0` → `1.3.1`) in:

- `package.json` → `"version"`
- `src-tauri/tauri.conf.json` → `"version"` (near the top)
- `src-tauri/Cargo.toml` → `version = ` (in `[package]`, near the top)

Then update `Cargo.lock` to match:

```powershell
cargo check --manifest-path src-tauri/Cargo.toml
```

### 4. Commit, tag and push

```powershell
git add package.json src-tauri/tauri.conf.json src-tauri/Cargo.toml src-tauri/Cargo.lock
git commit -m "Release 1.3.1"
git tag v1.3.1
git push origin main
git push origin v1.3.1
```

Use your version number everywhere `1.3.1` appears.

### 5. Write the release notes

Create `release\1.3.1-notes.md` (the `release` folder isn't committed). Copy
the notes of the previous release from GitHub as a starting point, and keep
the same sections:

1. One bold sentence: what this version is about.
2. **What's new:** what people will notice, in plain words.
3. **Download:** the table of files (update the version numbers).
4. **Requirements** and "Quit Top Notch from the tray icon before upgrading."
5. **Known limitations.**
6. **Verify your download** (update the file name).

Also think of a one-line **summary**: it's what installed copies show about
the update, e.g. "Fixes the volume display on a second monitor".

### 6. Build and publish

```powershell
pnpm release -Notes release\1.3.1-notes.md -Summary "Your one-line summary" -Publish
```

- It first checks that nothing is uncommitted, that the three versions agree and
  that you're on the commit tagged on GitHub, then runs the tests. If anything
  is wrong it says so and stops: nothing has been built or published yet.
- It asks for the **signing key password** (typing shows nothing; that's
  normal).
- It builds for about 5 minutes, then packages everything in `release\1.3.1\`
  and creates the GitHub release with the four files.
- **Wait until it prints `Published https://github.com/...`.** That last line
  means it's done; before it, the release isn't on GitHub yet.
- Without `-Publish` it only builds and packages, so you can look at the files
  first. Run it again with `-Publish` when you're happy (it builds again).

### 7. Check it worked

1. Open `https://github.com/sengsinthan/top-notch/releases`: the new release
   is marked **Latest** and has all four files.
2. Open
   `https://github.com/sengsinthan/top-notch/releases/latest/download/latest.json`:
   it shows the new version.
3. On a PC with the previous version installed: expand the notch → gear →
   General → **Check now**. It should offer the new version. Click
   **Update**: it installs and Top Notch restarts on the new version
   (version shown at the bottom of Settings → General).

## When something goes wrong

| Problem | What to do |
|---|---|
| `No signing key` | The key file isn't at `%USERPROFILE%\.tauri\top-notch.key`. Restore it from your backup. |
| Build fails with a password or key error | Wrong password. Run the command again. |
| `Tag v… isn't on GitHub yet` | You skipped `git push origin v1.3.1` in step 4. |
| `There are uncommitted changes` | Commit them as part of the release (then tag again, step 4), or undo them. |
| `Versions differ` | Set the same version in all three files (step 3), then commit and tag again. |
| `Tag v… on GitHub is commit …, but this is …` | You committed something after tagging. To release what's tagged: `git switch --detach v1.3.1`, run step 6 again, then `git switch main`. To release the newer code instead, use the next version number. |
| `Type check failed`, `UI tests failed` or `Rust tests failed` | Fix the problem, then commit and use the next version number (or, if nobody has the tag yet, move it). |
| `Release v… is already published` | It worked the first time (check the releases page). Don't run it again for the same version. |
| `gh release create failed` | Run `gh auth status`; if logged out, run `gh auth login`, then run step 6 again. If the release half-exists on GitHub, delete it there first. |
| You published a release with a bug | **Don't** delete it and reuse the number: some copies may already have updated. Fix the bug and release the next version (e.g. 1.3.2). |
| You published by mistake, minutes ago | Delete the release on GitHub, then `git push origin :refs/tags/v1.3.1` and `git tag -d v1.3.1`. Installed copies that already updated stay updated. |
| `pnpm app:build` fails on a normal build | Since 1.3.0 every release build is signed. Use `pnpm release` (without `-Publish`), or `pnpm app:dev` for development. |

## Testing a change to the updater itself

Only needed if you change how updating works (the updater plugin, its
settings in `tauri.conf.json`, or `src/services/updateService.ts`). The
safest way is to ask Claude to "test the update flow end to end with a
throwaway key". What that does, for reference:

1. Create a throwaway key: `pnpm tauri signer generate --ci -p "" -w <temp>\test.key`.
2. Build version A and a higher version B with `pnpm tauri build --config <file>`,
   where the file overrides `plugins.updater` to use the test public key, the
   endpoint `http://127.0.0.1:8765/latest.json`, and
   `"dangerousInsecureTransportProtocol": true`. Set
   `TAURI_SIGNING_PRIVATE_KEY` to the test key and
   `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` to empty.
3. Serve B's installer and a `latest.json` (signature = B's `.sig` file) on
   `127.0.0.1:8765`.
4. Install A (`installer.exe /S`), start it, wait 15 s, then Settings →
   General → Update. It should install B and restart as B.
5. Afterwards: delete the test key and builds, then **uninstall the test
   build and reinstall the real latest release**: the test build only checks
   the local test server, so it would never update again.

Never publish anything built with the throwaway key.
