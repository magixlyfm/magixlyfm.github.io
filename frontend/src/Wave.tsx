import { memo, useEffect, useRef, useState } from 'react';
import type { SongClock } from './Lyrics';
import { djEngine } from './djEngine';

/** off, looking for the station, or playing */
export type Power = 'off' | 'tuning' | 'on';

const PHONE = window.matchMedia('(pointer: coarse)').matches;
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
 * runs in waves while tuning in and moves with the music around the place that is playing. */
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

  useEffect(() => {
    let alive = true;
    setLevels([]);
    if (songId) {
      fetch(`${serverUrl}/api/wave?id=${encodeURIComponent(songId)}`)
        .then(r => (r.ok ? r.json() : []))
        .then(l => { if (alive && Array.isArray(l)) setLevels(l); })
        .catch(() => {});
    }
    return () => { alive = false; };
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
    const born = performance.now();
    let search = 0; // 0 to 1: how much the bars run in waves
    let loud = 0;
    let alive = 0; // 0 to 1: how much the bars listen to the music
    let drawn = born;

    const draw = () => {
      const at = Math.min(duration, readClock().time);
      const text = clockText(at);
      if (timeRef.current && timeRef.current.textContent !== text) timeRef.current.textContent = text;
      if (!width) return;
      const played = duration ? (at / duration) * width : 0;
      const now = performance.now();
      const dt = Math.min(0.1, (now - drawn) / 1000);
      drawn = now;
      const mode = STILL ? 'off' : powerRef.current;
      search += ((mode === 'tuning' ? 1 : 0) - search) * Math.min(1, dt * 6);
      const heard = mode === 'on' ? Math.min(1, djEngine.getSignalLevel() * 3.2) : 0;
      loud += (heard - loud) * Math.min(1, dt * (heard > loud ? 22 : 7));
      alive += ((mode === 'on' ? 1 : 0) - alive) * Math.min(1, dt * 3);
      const ripple = (now - onAt.current) / 1300; // runs out from the playing place when the sound arrives
      const head = played / STEP;
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = '#fff';
      for (let i = 0; i < bars.length; i++) {
        const x = i * STEP;
        const done = Math.min(1, Math.max(0, (played - x) / STEP));
        const age = levels.length ? Math.min(1, Math.max(0, (now - born - i * 3) / 650)) : 0;
        const away = Math.abs(i - head);
        const sway = search * (0.5 + 0.5 * Math.sin(now / 130 - i * 0.32));
        const ring = ripple < 1 && !STILL ? Math.exp(-(((away - ripple * bars.length) / 5) ** 2)) * (1 - ripple) : 0;
        const near = alive * Math.exp(-((away / 7) ** 2));
        const beat = near * loud * (0.75 + 0.25 * Math.sin(i * 2.4 + now / 170));
        ctx.globalAlpha = Math.min(1, 0.26 + 0.7 * done + 0.35 * sway + 0.5 * ring + 0.25 * beat);
        const calm = bars[i] * (1 - (1 - age) ** 3) * (1 - 0.7 * near);
        const h = Math.max(3, Math.min(1, calm * (1 - 0.45 * search) + 0.55 * sway + 0.45 * ring + 0.95 * beat) * height);
        ctx.beginPath();
        ctx.roundRect(x, (height - h) / 2, BAR, h, 1.5);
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
      draw();
    };
    const resized = new ResizeObserver(fit);
    resized.observe(canvas);
    fit();
    // Every frame only while something moves (every other one on a phone)
    let timer = 0;
    let raf = 0;
    let skipped = false;
    const loop = () => {
      const lively = performance.now() - born < 1500 || (!STILL && powerRef.current !== 'off') || search > 0.01;
      skipped = lively && PHONE && !skipped;
      if (!skipped) draw();
      if (lively) raf = requestAnimationFrame(loop);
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
