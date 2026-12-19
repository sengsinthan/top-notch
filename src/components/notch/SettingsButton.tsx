import { motion } from "framer-motion";
import { useUiStore } from "../../stores/uiStore";
import { useUpdateStore } from "../../stores/updateStore";
import { GearIcon } from "./icons";

/** The gear; a small dot on it means an update is ready (Settings → General). */
export function SettingsButton({ className }: { className: string }) {
  const setView = useUiStore((s) => s.setView);
  const update = useUpdateStore((s) => (s.status === "available" ? s.version : null));
  const label = update ? `Settings. Update to ${update} available` : "Settings";

  return (
    <motion.button
      type="button"
      className={`icon-button ${className}`}
      aria-label={label}
      title={update ? `Update to ${update} available` : "Settings"}
      whileTap={{ scale: 0.88, rotate: 30 }}
      onClick={(e) => {
        e.stopPropagation();
        setView("settings");
      }}
    >
      <GearIcon size={16} />
      {update && <span className="update-dot" aria-hidden="true" />}
    </motion.button>
  );
}
