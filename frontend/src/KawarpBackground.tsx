import React, { useEffect, useRef, useState } from 'react';
import Kawarp from '@kawarp/core';
import { djEngine } from './djEngine';

interface KawarpBackgroundProps {
  coverUrl?: string;
  serverUrl: string;
  isPlaying: boolean;
  accentHex?: string;
}

const PAUSED_RATE = 0.14;
const MOTION_INTENSITY = 1.45;
const RATE_QUIET = 0.62;
const RATE_LOUD = 2.6;
const RATE_UNANALYZED = 1.3;
const NEUTRAL_ENERGY = 0.34;
const ENERGY_ATTACK = 1.05;
const ENERGY_RELEASE = 2.6;
const PLAY_EASE = 0.6;
const FOLLOW_EASE = 0.8;
const SCALE_PER_ENERGY = 0.025;
const MAX_FRAME_STEP = 0.1;

const easeStep = (dt: number, tau: number) => (dt > 0 ? 1 - Math.exp(-dt / tau) : 0);

function playKawarpWithoutInternalLoop(kawarp: Kawarp) {
  kawarp.start();
  const loopObj = kawarp as unknown as { animationId: number | null };
  if (loopObj.animationId != null) {
    cancelAnimationFrame(loopObj.animationId);
    loopObj.animationId = null;
  }
}

async function fetchCoverBlob(url: string, serverUrl: string): Promise<Blob | null> {
  if (!url) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 7000);
  try {
    try {
      const direct = await fetch(url, { signal: ctrl.signal });
      if (direct.ok) {
        const b = await direct.blob();
        if (b && b.size > 0) return b;
      }
    } catch { /* fallback to proxy */ }
    if (/^https?:\/\//i.test(url) && serverUrl) {
      try {
        const proxied = await fetch(`${serverUrl}/api/proxy-image?url=${encodeURIComponent(url)}`, { signal: ctrl.signal });
        if (proxied.ok) {
          const b = await proxied.blob();
          if (b && b.size > 0) return b;
        }
      } catch { /* ignore */ }
    }
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function decodeImage(url: string, serverUrl: string): Promise<HTMLImageElement | null> {
  const blob = await fetchCoverBlob(url, serverUrl);
  if (!blob) return null;
  const objUrl = URL.createObjectURL(blob);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      resolve(img);
      window.setTimeout(() => URL.revokeObjectURL(objUrl), 4000);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objUrl);
      resolve(null);
    };
    img.src = objUrl;
  });
}

export const KawarpBackground: React.FC<KawarpBackgroundProps> = ({
  coverUrl,
  serverUrl,
  isPlaying,
  accentHex = '#2a2e45'
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const kawarpRef = useRef<Kawarp | null>(null);
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const loadedUrlRef = useRef<string>('');
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const baseOpts = {
      warpIntensity: 0.72,
      blurPasses: 7,
      animationSpeed: 1,
      transitionDuration: 1000,
      saturation: 1.5,
      dithering: 0.008,
      tintIntensity: 0,
      scale: 1
    };

    let kawarp: Kawarp | null = null;
    try {
      kawarp = new Kawarp(canvas, { ...baseOpts, highPrecisionInput: true });
    } catch {
      try {
        kawarp = new Kawarp(canvas, baseOpts);
      } catch {
        setFallback(true);
        return;
      }
    }

    kawarpRef.current = kawarp;
    try {
      playKawarpWithoutInternalLoop(kawarp);
    } catch { /* ignore */ }

    let rafId = 0;
    let disposed = false;
    let lastTs: number | null = null;
    let clockTime = 0;
    let clockPlay = isPlayingRef.current ? 1 : 0;
    let clockFollow = 0;
    let clockEnergy = NEUTRAL_ENERGY;

    const tick = (ts: number) => {
      if (disposed || !kawarpRef.current) return;
      rafId = requestAnimationFrame(tick);
      if (document.hidden) {
        lastTs = null;
        return;
      }
      const rawDt = lastTs === null ? 0 : (ts - lastTs) / 1000;
      lastTs = ts;
      const dt = Math.min(Math.max(rawDt, 0), MAX_FRAME_STEP);

      const playing = isPlayingRef.current;
      let hasSignal = false;
      let targetEnergy = NEUTRAL_ENERGY;
      if (playing) {
        const rms = djEngine.getSignalLevel();
        if (rms > 0.003) {
          hasSignal = true;
          targetEnergy = Math.min(1, Math.max(0, (rms - 0.02) / 0.22));
        }
      }

      clockPlay += ((playing ? 1 : 0) - clockPlay) * easeStep(dt, PLAY_EASE);
      clockFollow += ((hasSignal ? 1 : 0) - clockFollow) * easeStep(dt, FOLLOW_EASE);
      if (dt > 0) {
        const tau = targetEnergy > clockEnergy ? ENERGY_ATTACK : ENERGY_RELEASE;
        clockEnergy += (targetEnergy - clockEnergy) * easeStep(dt, tau);
      }

      const musicRate = RATE_QUIET + (RATE_LOUD - RATE_QUIET) * clockEnergy;
      const playingRate = (RATE_UNANALYZED + (musicRate - RATE_UNANALYZED) * clockFollow) * MOTION_INTENSITY;
      const rate = PAUSED_RATE + (playingRate - PAUSED_RATE) * clockPlay;
      clockTime += dt * rate;

      const targetScale = 1 + SCALE_PER_ENERGY * clockEnergy * MOTION_INTENSITY * clockPlay * clockFollow;
      try {
        if (kawarpRef.current.scale !== targetScale) kawarpRef.current.scale = targetScale;
        kawarpRef.current.renderFrame(clockTime);
      } catch { /* ignore */ }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      try { kawarp?.stop(); } catch { /* ignore */ }
      try { kawarp?.dispose?.(); } catch { /* ignore */ }
      kawarpRef.current = null;
    };
  }, []);

  useEffect(() => {
    const kw = kawarpRef.current;
    if (!kw || !coverUrl || coverUrl === loadedUrlRef.current) return;
    let cancelled = false;
    loadedUrlRef.current = coverUrl;

    decodeImage(coverUrl, serverUrl).then((img) => {
      if (cancelled || !kw || !img) return;
      try {
        kw.loadImageElement(img);
      } catch { /* ignore */ }
    });

    return () => {
      cancelled = true;
    };
  }, [coverUrl, serverUrl]);

  return (
    <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden bg-[#0a0a0d]">
      {!fallback ? (
        <canvas
          ref={canvasRef}
          className="w-full h-full block"
          style={{ filter: 'saturate(2.5) brightness(0.72)' }}
        />
      ) : (
        coverUrl && (
          <img
            src={coverUrl}
            alt=""
            className="w-full h-full object-cover scale-125 blur-[95px] opacity-65 transition-all duration-1000"
          />
        )
      )}
      <div
        className="absolute inset-0 transition-colors duration-1000"
        style={{
          background: `radial-gradient(120% 95% at 18% 12%, ${accentHex}16 0%, transparent 62%), linear-gradient(180deg, rgba(10,10,13,0.06) 0%, rgba(10,10,13,0.22) 100%)`
        }}
      />
      {/* Subtle film grain keeps dark Kawarp gradients crisp & analog (never muddy/banded) */}
      <div
        className="absolute inset-0 opacity-[0.032] mix-blend-overlay"
        style={{
          backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.82' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`
        }}
      />
    </div>
  );
};
