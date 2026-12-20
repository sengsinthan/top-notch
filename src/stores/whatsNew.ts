/** True when `a` is a higher x.y.z version than `b`; false if either isn't one. */
export function isNewerVersion(a: string, b: string): boolean {
  const parse = (v: string) => (/^\d+\.\d+\.\d+$/.test(v) ? v.split(".").map(Number) : null);
  const x = parse(a);
  const y = parse(b);
  if (!x || !y) return false;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

/**
 * The version to announce as "Updated to …", or null. `lastSeen` is null on a
 * fresh install (nothing to announce) and "0.0.0" for settings saved before
 * this feature existed, so people updating to it are told too.
 */
export function whatsNewVersion(current: string | null, lastSeen: string | null): string | null {
  if (current === null || lastSeen === null) return null;
  return isNewerVersion(current, lastSeen) ? current : null;
}
