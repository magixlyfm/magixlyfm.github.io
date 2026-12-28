import { memo, useEffect, useRef, useState } from 'react';
import type { SongClock } from './Lyrics';

const clockText = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

interface WaveProps {
  songId: string;
  serverUrl: string;
  duration: number;
  readClock: () => SongClock;
}

/** The real loudness of the whole song, from its quiet intro to the last chorus. It fills up as the song plays. */
export const Wave = memo(function Wave({ songId, serverUrl, duration, readClock }: WaveProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const timeRef = useRef<HTMLSpanElement | null>(null);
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

    const draw = () => {
      const at = Math.min(duration, readClock().time);
      const text = clockText(at);
      if (timeRef.current && timeRef.current.textContent !== text) timeRef.current.textContent = text;
      if (!width) return;
      const played = duration ? (at / duration) * width : 0;
      const grown = levels.length ? 1 - (1 - Math.min(1, (performance.now() - born) / 700)) ** 3 : 0;
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = '#fff';
      for (let i = 0; i < bars.length; i++) {
        const x = i * STEP;
        const done = Math.min(1, Math.max(0, (played - x) / STEP));
        ctx.globalAlpha = 0.26 + 0.7 * done;
        const h = Math.max(3, bars[i] * grown * height);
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
    // Quick only while the bars grow in
    let timer = 0;
    const loop = () => { draw(); timer = window.setTimeout(loop, performance.now() - born < 800 ? 16 : 200); };
    loop();
    return () => { clearTimeout(timer); resized.disconnect(); };
  }, [levels, duration, readClock]);

  return (
    <div className="fm-wave">
      <span ref={timeRef}>0:00</span>
      <canvas ref={canvasRef} aria-hidden="true" />
      <span>{clockText(duration)}</span>
    </div>
  );
});
