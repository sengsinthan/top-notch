import { motion } from "framer-motion";
import { useUiStore } from "../../stores/uiStore";
import { useUpdateStore } from "../../stores/updateStore";
import { useWhatsNewVersion } from "../../hooks/useWhatsNew";
import { GearIcon } from "./icons";

/** The gear; a small dot means an update is ready or one was just installed (Settings → General). */
export function SettingsButton({ className }: { className: string }) {
  const setView = useUiStore((s) => s.setView);
  const update = useUpdateStore((s) => (s.status === "available" ? s.version : null));
  const whatsNew = useWhatsNewVersion();
  const note = update ? `Update to ${update} available` : whatsNew ? `Updated to v${whatsNew}: see what's new` : null;
  const label = note ? `Settings. ${note}` : "Settings";

  return (
    <motion.button
      type="button"
      className={`icon-button ${className}`}
      aria-label={label}
      title={note ?? "Settings"}
      whileTap={{ scale: 0.88, rotate: 30 }}
      onClick={(e) => {
        e.stopPropagation();
        setView("settings");
      }}
    >
      <GearIcon size={16} />
      {note && <span className="update-dot" aria-hidden="true" />}
    </motion.button>
  );
}
