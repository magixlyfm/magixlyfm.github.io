import { memo, useEffect, useRef, useState } from 'react';
import type { SongClock } from './Lyrics';
import { djEngine } from './djEngine';

/** off, looking for the station, or playing */
export type Power = 'off' | 'tuning' | 'on';

const STILL = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const clockText = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

interface WaveProps {
  songId: string;
  serverUrl: string;
  duration: number;
  readClock: () => SongClock;
  power: Power;
}

/** The real loudness of the whole song, from its quiet intro to the last chorus. It fills up as the song plays,
 * runs in waves while tuning in and flows from the shape of one song into the next. */
export const Wave = memo(function Wave({ songId, serverUrl, duration, readClock, power }: WaveProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const timeRef = useRef<HTMLSpanElement | null>(null);
  const powerRef = useRef<Power>(power);
  const onAt = useRef<number>(-Infinity);
  if (powerRef.current !== power) {
    powerRef.current = power;
    if (power === 'on') onAt.current = performance.now();
  }
  const [levels, setLevels] = useState<number[]>([]);
  const shownRef = useRef<number[]>([]); // the bars as they stand now, 0 to 1

  useEffect(() => {
    let alive = true;
    let timer = 0;
    // A song that has just come may still be being measured: ask again until its shape is known
    const ask = (tries: number) => fetch(`${serverUrl}/api/wave?id=${encodeURIComponent(songId)}`)
      .then(r => (r.ok ? r.json() : []))
      .catch(() => [])
      .then(l => {
        if (!alive) return;
        if (Array.isArray(l) && l.length) setLevels(l);
        else {
          if (!tries) setLevels([]);
          if (tries < 12) timer = window.setTimeout(() => void ask(tries + 1), 1500 + tries * 700);
        }
      });
    if (songId) void ask(0); else setLevels([]);
    return () => { alive = false; clearTimeout(timer); };
  }, [songId, serverUrl]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    let width = 0;
    let height = 0;
    let bars: number[] = [];
    const BAR = 3;
    const STEP = 5;
    const shown = shownRef.current;
    let search = 0; // 0 to 1: how much the bars run in waves
    let loud = 0;
    let drawn = performance.now();
    let moving = true;

    const draw = () => {
      const at = Math.min(duration, readClock().time);
      const text = clockText(at);
      if (timeRef.current && timeRef.current.textContent !== text) timeRef.current.textContent = text;
      if (!width) return;
      const now = performance.now();
      const dt = Math.min(0.1, (now - drawn) / 1000);
      drawn = now;
      const mode = STILL ? 'off' : powerRef.current;
      // The same pace on every screen, however many frames a second it shows
      const ease = (speed: number) => 1 - Math.exp(-dt * speed);
      search += ((mode === 'tuning' ? 1 : 0) - search) * ease(4);
      const heard = mode === 'on' ? Math.min(1, djEngine.getSignalLevel() * 3) : 0;
      loud += (heard - loud) * ease(heard > loud ? 9 : 2.5);
      const head = duration ? (at / duration) * bars.length : 0;
      const ripple = (now - onAt.current) / 1700; // runs out from the playing place when the sound arrives
      moving = false;
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = '#fff';
      for (let i = 0; i < bars.length; i++) {
        const gap = bars[i] - (shown[i] ??= 0);
        if (Math.abs(gap) > 0.002) { shown[i] = STILL ? bars[i] : shown[i] + gap * ease(3.2 + 2.6 * (1 - i / bars.length)); moving = true; }
        const done = Math.min(1, Math.max(0, (head - i) / 1.6 + 0.3)); // the light moves on softly from bar to bar
        const away = i - head;
        const near = Math.exp(-((away / 9) ** 2));
        const sway = search * (0.5 + 0.5 * Math.sin(now / 260 - i * 0.2));
        const ring = ripple < 1 && !STILL ? Math.exp(-(((Math.abs(away) - ripple * bars.length) / 9) ** 2)) * (1 - ripple) ** 2 : 0;
        ctx.globalAlpha = Math.min(1, 0.28 + 0.68 * done + 0.3 * sway + 0.35 * ring);
        const h = Math.max(3, Math.min(1, shown[i] * (1 - 0.5 * search) * (0.9 + 0.22 * near * loud) + 0.45 * sway + 0.25 * ring) * height);
        ctx.beginPath();
        ctx.roundRect(i * STEP, (height - h) / 2, BAR, h, 1.5);
        ctx.fill();
      }
    };
    const fit = () => {
      const ratio = window.devicePixelRatio || 1;
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      const count = Math.floor((width + STEP - BAR) / STEP);
      bars = Array.from({ length: count }, (_, i) => {
        const from = Math.floor((i / count) * levels.length);
        const part = levels.slice(from, Math.max(from + 1, Math.floor(((i + 1) / count) * levels.length)));
        return part.length ? part.reduce((a, b) => a + b, 0) / part.length / 100 : 0;
      });
      // Quiet songs fill the space like loud ones: what counts is the shape
      const order = [...bars].sort((x, y) => x - y);
      const low = (order[Math.floor(count * 0.05)] || 0) * 0.7;
      const high = order[Math.floor(count * 0.97)] || 0;
      if (high - low > 0.01) bars = bars.map(b => 0.08 + 0.88 * Math.min(1, Math.max(0, (b - low) / (high - low))) ** 1.15);
      draw();
    };
    const resized = new ResizeObserver(fit);
    resized.observe(canvas);
    fit();
    // Every frame only while something moves
    let timer = 0;
    let raf = 0;
    const loop = () => {
      draw();
      if (moving || search > 0.01 || (!STILL && powerRef.current !== 'off')) raf = requestAnimationFrame(loop);
      else timer = window.setTimeout(loop, 120);
    };
    loop();
    return () => { clearTimeout(timer); cancelAnimationFrame(raf); resized.disconnect(); };
  }, [levels, duration, readClock]);

  return (
    <div className="fm-wave">
      <span ref={timeRef}>0:00</span>
      <canvas ref={canvasRef} aria-hidden="true" />
      <span>{clockText(duration)}</span>
    </div>
  );
});
