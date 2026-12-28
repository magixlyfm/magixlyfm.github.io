import { useEffect, useState } from 'react';

export interface CoverTint {
  /** OKLCH hue in degrees */
  hue: number;
  /** 0 for black-and-white covers, up to 1 for strongly coloured ones */
  strength: number;
}

const NEUTRAL: CoverTint = { hue: 255, strength: 0.75 };
const HUE_BINS = 24;

/** Finds the hue that carries the most colour in the picture, ignoring greys, blacks and whites. */
export function readTint(img: HTMLImageElement): CoverTint {
  const size = 48;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return NEUTRAL;
  ctx.drawImage(img, 0, 0, size, size);
  const { data } = ctx.getImageData(0, 0, size, size);

  const bins = Array.from({ length: HUE_BINS }, () => ({ weight: 0, a: 0, b: 0 }));
  const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  for (let i = 0; i < data.length; i += 4) {
    const r = linear(data[i] / 255), g = linear(data[i + 1] / 255), bl = linear(data[i + 2] / 255);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * bl);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * bl);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * bl);
    const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    const b = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    const chroma = Math.hypot(a, b);
    if (chroma < 0.025) continue;
    const hue = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
    const bin = bins[Math.floor(hue / (360 / HUE_BINS)) % HUE_BINS];
    // Vivid accents beat large dull areas; muted skin and wood tones would only give a muddy brown
    const skin = hue > 25 && hue < 85 && chroma < 0.13;
    const weight = chroma * chroma * (skin ? 0.12 : 1);
    bin.weight += weight;
    bin.a += a * weight;
    bin.b += b * weight;
  }

  // Judge each bin together with its neighbours so one colour split across two bins still wins
  const around = (i: number, k: 'weight' | 'a' | 'b') =>
    bins[(i + HUE_BINS - 1) % HUE_BINS][k] + bins[i][k] + bins[(i + 1) % HUE_BINS][k];
  let best = 0;
  for (let i = 1; i < HUE_BINS; i++) if (around(i, 'weight') > around(best, 'weight')) best = i;
  const strength = Math.min(1, around(best, 'weight') / (size * size) / 0.0025);
  if (strength < 0.012) return NEUTRAL;
  const found = ((Math.atan2(around(best, 'b'), around(best, 'a')) * 180) / Math.PI + 360) % 360;
  // No pink pages: pink and magenta covers get deep violet, reds stay red
  const hue = found > 295 || found < 15 ? 290 : found;
  return { hue: Math.round(hue), strength: Math.max(0.75, strength) };
}

/** Tint of the current cover. Goes through our backend because the browser blocks reading pixels from other sites. */
export function useCoverTint(coverUrl: string | undefined, serverUrl: string): CoverTint {
  const [tint, setTint] = useState<CoverTint>(NEUTRAL);
  useEffect(() => {
    if (!coverUrl) return;
    let alive = true;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!alive) return;
      try { setTint(readTint(img)); } catch { setTint(NEUTRAL); }
    };
    img.onerror = () => { if (alive) setTint(NEUTRAL); };
    img.src = `${serverUrl}/api/proxy-image?url=${encodeURIComponent(coverUrl)}`;
    return () => { alive = false; };
  }, [coverUrl, serverUrl]);
  return tint;
}
