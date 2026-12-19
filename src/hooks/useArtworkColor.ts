import { useEffect, useState } from "react";

const cache = new Map<string, string>();

/**
 * A vivid accent colour sampled from the artwork (or null). The image is
 * drawn into an 12×12 canvas once per artwork, so this is cheap.
 */
export function useArtworkColor(dataUrl: string | null, enabled: boolean): string | null {
  const [color, setColor] = useState<string | null>(() => (dataUrl && cache.get(dataUrl)) || null);

  useEffect(() => {
    if (!enabled || !dataUrl) return setColor(null);
    const hit = cache.get(dataUrl);
    if (hit) return setColor(hit);
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      const c = sample(img);
      cache.set(dataUrl, c);
      if (cache.size > 16) cache.delete(cache.keys().next().value as string);
      setColor(c);
    };
    img.src = dataUrl;
    return () => {
      cancelled = true;
    };
  }, [dataUrl, enabled]);

  return enabled ? color : null;
}

function sample(img: HTMLImageElement): string {
  const size = 12;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return "#ffffff";
  ctx.drawImage(img, 0, 0, size, size);
  const { data } = ctx.getImageData(0, 0, size, size);

  // Weight pixels by saturation so the accent comes from colourful areas.
  let r = 0, g = 0, b = 0, wsum = 0;
  for (let i = 0; i < data.length; i += 4) {
    const [pr, pg, pb] = [data[i], data[i + 1], data[i + 2]];
    const max = Math.max(pr, pg, pb), min = Math.min(pr, pg, pb);
    const w = (max - min) / 255 + 0.05;
    r += pr * w; g += pg * w; b += pb * w; wsum += w;
  }
  const [h, s] = rgbToHs(r / wsum, g / wsum, b / wsum);
  // Normalise to a readable accent on black.
  return `hsl(${Math.round(h)} ${Math.round(Math.min(85, Math.max(35, s * 100)))}% 68%)`;
}

function rgbToHs(r: number, g: number, b: number): [number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const d = max - min;
  if (d === 0) return [0, 0];
  const l = (max + min) / 2;
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  return [h, s];
}
