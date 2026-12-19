# Project: TOP NOTCH
## Windows Dynamic Island Music Player

> **Status note:** This is the original brief the project was built from,
> kept for reference. The app as it now works is described in
> [README.md](README.md). Differences from the brief:
>
> - **Window:** the native window has one fixed size and is never resized
>   while animating (resizing a transparent WebView2 window makes its content
>   jump). The area outside the pill is click-through instead.
> - **Added beyond the brief:** per-app volume by scrolling over the notch,
>   a short banner showing the new song on track change, hiding while a
>   full-screen app is in front, hiding when nothing is playing, a tray menu,
>   and an island/notch style setting.
> - **Still open:** multiple monitors (the notch uses the primary monitor only).

You are a senior Windows desktop application engineer specializing in Tauri 2, Rust, React, TypeScript, and Windows native APIs.

Your task is to build a polished Windows desktop application called **Top Notch**.

The application is inspired by Apple's macOS Dynamic Island. It is a floating, pill-shaped music controller positioned at the top-center of the Windows screen.

The application must always stay visible above other windows and provide a beautiful, minimal, animated music-control experience.

## 1. Core Requirements

### Platform
- Windows 10/11.
- Tauri 2.
- React + TypeScript.
- pnpm package manager.
- Rust backend.

### Main functionality
1. Always-on-top floating window.
2. Frameless and transparent window.
3. Positioned at the top-center of the primary display.
4. Display currently playing music information.
5. Display album artwork.
6. Play/Pause controls.
7. Previous and Next track controls.
8. Playback progress indicator.
9. Current playback time and duration.
10. Discover supported Windows media sessions.
11. React to media changes in real time.
12. Smooth expand and collapse animations.

The application must not become a full-screen application or a traditional music-player window.

---

# 2. Development Rules

Follow these rules throughout development:

- Build incrementally, phase by phase.
- Do not implement everything in one step.
- Before starting a phase, inspect the existing project.
- Do not overwrite existing working code without understanding it.
- Keep the architecture simple and maintainable.
- Avoid unnecessary abstractions.
- Use TypeScript strict mode.
- Use reusable React components.
- Use Zustand for shared application state.
- Use Framer Motion for animations.
- Use Rust for Windows native integration.
- Keep frontend and backend responsibilities separate.
- Handle errors and unavailable media sessions gracefully.
- Do not use fake data in production functionality.
- Temporary mock data is allowed during UI development.
- Do not claim a feature is complete until it has been tested.

After completing each phase:
1. Explain what was implemented.
2. List created and modified files.
3. Run the appropriate tests.
4. Fix errors before continuing.
5. Wait for my approval before moving to the next phase.

# 3. Application UI Design

Use a macOS Dynamic Island-inspired design.

### Design language
- Pure black or near-black pill.
- Rounded capsule shape.
- Minimal typography.
- Subtle shadows.
- Smooth expansion animations.
- Elegant spacing.
- High-quality album artwork presentation.
- Dark theme.
- No unnecessary borders.
- No traditional Windows title bar.

Suggested colors:

- Background: #090909
- Secondary background: #171717
- Primary text: #FFFFFF
- Secondary text: #A1A1AA
- Accent: #FFFFFF
- Progress track: #333333

Use a modern sans-serif font.

## 4. UI States

Implement three main UI states.

### State A: Compact / Idle

The default collapsed pill.

Display:
- Small application indicator.
- Current playing status.
- Small album artwork or animated waveform.
- Minimal playback indicator.

When nothing is playing, show an elegant idle state.

### State B: Expanded

When the user clicks the pill, smoothly expand it.

Display:
- Album artwork.
- Song title.
- Artist name.
- Previous button.
- Play/Pause button.
- Next button.
- Playback progress bar.
- Current playback time.
- Total duration.

Use a horizontal layout with album artwork on the left and track information and controls on the right.

### State C: Interactive

When the user interacts with the expanded interface:
- Playback controls must work.
- Progress must update.
- Track information must update when the current media changes.
- Album artwork must change with the track.
- Display loading and unavailable states.
- Support keyboard accessibility.

The expanded interface must not cover too much screen space.

# 5. Technical Architecture

Use the following logical structure:

src/
  components/
    notch/
      NotchWindow.tsx
      CompactView.tsx
      ExpandedView.tsx
      IdleView.tsx
      AlbumArtwork.tsx
      PlaybackControls.tsx
      ProgressBar.tsx
      TrackInformation.tsx

  hooks/
    useMediaSession.ts
    usePlayback.ts

  stores/
    mediaStore.ts
    uiStore.ts

  services/
    mediaService.ts

  types/
    media.ts

  utils/
    formatTime.ts

  styles/
    globals.css
    notch.css

src-tauri/
  src/
    main.rs
    lib.rs
    media/
      mod.rs
      session.rs
      controls.rs
      models.rs

Keep the structure flexible and do not create unnecessary files.

# 6. Windows Media Integration

This is one of the most important parts of the project.

Implement native Windows media integration using Windows Runtime APIs.

Investigate and use:
- GlobalSystemMediaTransportControlsSessionManager
- GlobalSystemMediaTransportControlsSession
- GlobalSystemMediaTransportControlsSessionMediaProperties
- GlobalSystemMediaTransportControlsSessionPlaybackInfo
- GlobalSystemMediaTransportControlsSessionTimelineProperties

Required functionality:

### Discover sessions
- Request the current media session manager.
- Discover available media sessions.
- Identify the current active session.
- Handle applications such as Spotify, supported browsers, and other SMTC-compatible players.

### Retrieve media information
- Title.
- Artist.
- Album title.
- Album artwork.
- Playback status.
- Playback timeline.
- Duration.

### Playback controls
Implement:
- Play.
- Pause.
- Toggle Play/Pause.
- Next track.
- Previous track.
- Seek to a specific position when supported.

### Real-time updates
Listen for:
- Current session changes.
- Media properties changes.
- Playback information changes.
- Timeline changes.

Expose these updates to React through Tauri events.

Do not poll excessively. Prefer native event subscriptions and use a reasonable fallback refresh interval when necessary.

Important:
- Check API availability and permissions on supported Windows versions.
- Handle sessions that do not expose all metadata.
- Handle applications that do not support every transport control.
- Properly release event handlers and resources.
- Do not assume every media application implements SMTC completely.

# 7. Tauri Window Configuration

Configure the application window to support:

- Transparent background.
- No decorations.
- Always on top.
- No standard title bar.
- Initial position at the top-center of the primary monitor.
- Appropriate window dimensions.
- No unnecessary taskbar presence.
- Smooth resizing between compact and expanded states.
- No unwanted white background or flickering.

Use Tauri 2 APIs and appropriate Rust/native Windows APIs where needed.

The application should:
- Start in compact mode.
- Remain visible above normal application windows.
- Recalculate its position when the display resolution changes.
- Respect different screen scaling factors.
- Support multiple monitors in a future phase.

Make sure the transparent window does not create a large invisible region that blocks mouse interaction with the rest of the desktop.

# 8. Animation Requirements

Use Framer Motion.

Animations should feel like macOS Dynamic Island.

Implement:
- Expand animation.
- Collapse animation.
- Album artwork transitions.
- Track change transitions.
- Playback button transitions.
- Subtle waveform animation.
- Progress bar animation.

Animations must be smooth and lightweight.

Avoid excessive bouncing or exaggerated motion.

# 9. Phase-by-Phase Development Plan

## Phase 1: Project Foundation

Tasks:
- Inspect the development environment.
- Verify Node.js, pnpm, Rust, and Tauri prerequisites.
- Create the Tauri 2 application.
- Configure React and TypeScript.
- Install Tailwind CSS, Framer Motion, and Zustand.
- Configure development scripts.
- Create the initial folder structure.
- Verify that the application launches.

Deliverable:
A working blank Tauri desktop application.

## Phase 2: Floating Notch Window

Tasks:
- Remove the native window decorations.
- Configure transparent background.
- Enable always-on-top.
- Position the window at the top-center.
- Implement compact and expanded window dimensions.
- Implement smooth window resizing.
- Test mouse interaction and desktop click-through behavior.
- Prevent the invisible window area from blocking other applications.

Deliverable:
A working floating black pill that remains above other applications.

## Phase 3: UI Development

Tasks:
- Implement CompactView.
- Implement ExpandedView.
- Implement IdleView.
- Implement album artwork component.
- Implement track information.
- Implement playback controls.
- Implement progress bar.
- Implement animations.
- Use temporary mock media data.

Deliverable:
A complete interactive UI using mock data.

## Phase 4: Windows Media Session Integration

Tasks:
- Investigate Windows Runtime bindings compatible with the current Rust toolchain.
- Implement media session discovery.
- Retrieve track metadata.
- Retrieve playback information.
- Retrieve album artwork.
- Implement session switching.
- Handle unsupported media applications.
- Implement error handling.

Deliverable:
The application can detect actual Windows media sessions.

## Phase 5: Playback Controls

Tasks:
- Implement Play/Pause.
- Implement Next.
- Implement Previous.
- Implement Seek.
- Connect all controls to the Windows media session.
- Update UI based on native events.
- Ensure controls target the selected session.

Deliverable:
Real music control from the floating notch.

## Phase 6: Real-Time Synchronization

Tasks:
- Subscribe to native media session events.
- Synchronize track information.
- Synchronize playback status.
- Synchronize playback progress.
- Handle media session disappearance.
- Handle switching between media players.
- Avoid unnecessary UI updates.

Deliverable:
A responsive music notch that stays synchronized with the actual player.

## Phase 7: Polish and User Experience

Tasks:
- Improve animations.
- Add hover effects.
- Improve album artwork transitions.
- Add keyboard accessibility.
- Handle long track names.
- Add loading states.
- Add no-media state.
- Add application startup behavior.
- Add settings for notch positioning and appearance.

Deliverable:
A polished desktop experience.

## Phase 8: Build and Distribution

Tasks:
- Configure Windows release builds.
- Create application icon.
- Configure installer.
- Test clean installation.
- Test application startup.
- Test on Windows 10/11 where supported.
- Verify application resource usage.
- Fix production build issues.

Deliverable:
A distributable Windows installer.

# 10. Acceptance Criteria

The project is complete when:

1. Application launches successfully.
2. A black pill appears at the top-center of the screen.
3. The pill stays above normal windows.
4. Clicking the pill expands and collapses it smoothly.
5. Actual playing media information is displayed.
6. Album artwork is displayed when available.
7. Play/Pause works.
8. Previous and Next work when supported.
9. Playback progress updates correctly.
10. Track changes update the interface.
11. No-media state works correctly.
12. The application does not unnecessarily consume system resources.
13. The production Windows build works.

# 11. Start Development

Start with Phase 1 ONLY.

First inspect the current project directory and development environment.

If the project does not exist, create it.

If the project already exists, inspect its structure before making changes.

Do not implement Phase 2 or later until I approve Phase 1.

Explain every important technical decision, especially the Windows media integration approach.

Begin now.