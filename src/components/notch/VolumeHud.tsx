import { AnimatePresence, motion } from "framer-motion";
import { useMediaStore } from "../../stores/mediaStore";
import type { ReactNode } from "react";
import { lockKeyText, useLockKeyStore } from "../../stores/lockKeyStore";
import { batteryText, useSystemStatusStore } from "../../stores/systemStatusStore";
import { useSystemVolumeStore } from "../../stores/systemVolumeStore";
import { useVolumeStore } from "../../stores/volumeStore";
import { micAlertText, startedText, usePrivacyStore } from "../../stores/privacyStore";
import { BatteryIcon, CameraIcon, LockKeyIcon, MicIcon, VolumeIcon } from "./icons";

interface Props {
  /** Covers the whole pill when collapsed; a strip along the bottom when expanded. */
  full: boolean;
  accent: string | null;
  /** The player's volume can be shown (a player is open and the notch isn't in settings). */
  player: boolean;
}

/**
 * Shown while the player's volume is being changed (scroll or shortcut), when
 * the system volume changes, when Caps Lock / Num Lock is toggled, for battery
 * alerts, when the microphone is muted or unmuted, and when an app starts
 * using the microphone or camera. The player's volume wins, as it is what the
 * user is changing from the notch; then the microphone (usually the mute
 * shortcut just pressed), the battery (a low battery matters most), an app
 * starting the microphone or camera, a lock key, and the system volume.
 */
export function VolumeHud({ full, accent, player }: Props) {
  const playerVisible = useVolumeStore((s) => s.visible) && player;
  const level = useVolumeStore((s) => s.level);
  const unavailable = useVolumeStore((s) => s.unavailable);
  const appName = useMediaStore((s) => s.state.appName);
  const system = useSystemVolumeStore();
  const lock = useLockKeyStore();
  const battery = useSystemStatusStore((s) => s.battery);
  const micAlert = usePrivacyStore((s) => s.micAlert);
  const started = usePrivacyStore((s) => s.started);

  let content: {
    key: string;
    label: string;
    icon: ReactNode;
    bar: number | null;
    text: string;
    bright?: boolean;
    tone?: "warn" | "danger";
  } | null = null;
  const volIcon = (level: number) => <VolumeIcon size={15} level={level} className="shrink-0 text-notch-fg/85" />;
  if (playerVisible) {
    const pct = level === null ? null : Math.round(level * 100);
    const noAudio = `No audio from ${appName ?? "this app"}`;
    content = unavailable
      ? { key: "player", label: noAudio, icon: volIcon(0), bar: null, text: noAudio }
      : {
          key: "player",
          label: pct === null ? `${appName ?? "Player"} volume` : `${appName ?? "Player"} volume ${pct}%`,
          icon: volIcon(level ?? 0.5),
          bar: level ?? 0,
          text: pct === null ? "" : `${pct}%`,
        };
  } else if (micAlert) {
    // Right after the player's volume: usually the answer to the mute shortcut just pressed.
    const text = micAlertText(micAlert);
    content = {
      key: `mic-${micAlert}`,
      label: text,
      icon: <MicIcon size={15} off={micAlert !== "unmuted"} className={`shrink-0 ${micAlert === "muted" ? "mic-muted" : "text-notch-fg/85"}`} />,
      bar: null,
      text,
      bright: micAlert !== "noMic",
    };
  } else if (battery) {
    const text = batteryText(battery);
    const tone = battery.kind === "critical" ? "danger" : battery.kind === "low" ? "warn" : undefined;
    content = {
      key: `battery-${battery.kind}`,
      label: text,
      icon: (
        <BatteryIcon
          size={17}
          level={battery.percent / 100}
          charging={battery.pluggedIn && battery.kind !== "full"}
          className={`shrink-0 ${tone ? `hud-${tone}` : "text-notch-fg/85"}`}
        />
      ),
      bar: null,
      text,
      bright: true,
      tone,
    };
  } else if (started) {
    const text = startedText(started);
    content = {
      key: `started-${started.device}-${started.app}`,
      label: text,
      icon:
        started.device === "camera" ? (
          <CameraIcon size={15} className="camera-in-use shrink-0" />
        ) : (
          <MicIcon size={15} className="mic-in-use shrink-0" />
        ),
      bar: null,
      text,
      bright: true,
    };
  } else if (lock.visible) {
    const text = lockKeyText(lock.key, lock.on);
    content = {
      key: `lock-${lock.key}`,
      label: text,
      icon: <LockKeyIcon size={15} lockKey={lock.key} on={lock.on} className="shrink-0" />,
      bar: null,
      text,
      bright: lock.on,
    };
  } else if (system.visible) {
    const pct = Math.round(system.level * 100);
    content = {
      key: "system",
      label: system.muted ? "System volume muted" : `System volume ${pct}%`,
      icon: volIcon(system.muted ? 0 : system.level),
      bar: system.muted ? 0 : system.level,
      text: system.muted ? "Muted" : `${pct}%`,
    };
  }

  return (
    <AnimatePresence>
      {content && (
        <motion.div
          key={content.key}
          className={`volume-hud ${full ? "volume-hud--full" : "volume-hud--strip"}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14, ease: "easeOut" }}
          role="status"
          aria-label={content.label}
        >
          {content.icon}
          {content.bar === null ? (
            <span className={`truncate ${content.tone ? `hud-${content.tone}` : content.bright ? "text-notch-fg" : "text-notch-muted"}`}>
              {content.text}
            </span>
          ) : (
            <>
              <div className="volume-track">
                <div
                  className="volume-fill"
                  style={{ transform: `scaleX(${content.bar})`, background: accent ?? undefined }}
                />
              </div>
              <span className="volume-pct">{content.text}</span>
            </>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
