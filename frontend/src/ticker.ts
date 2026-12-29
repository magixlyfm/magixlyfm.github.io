/**
 * Timers that also run on time with the screen off. Browsers slow the page's own timers down to one a second or
 * less when nobody looks at it, but not those of a worker. Whichever comes first counts.
 */
let worker: Worker | null = null;
let count = 0;
const waiting = new Map<number, () => void>();

try {
  const code = 'onmessage = e => setTimeout(() => postMessage(e.data[0]), e.data[1]);';
  worker = new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
  worker.onmessage = (e: MessageEvent<number>) => waiting.get(e.data)?.();
  worker.onerror = () => { worker = null; };
} catch { /* the page's own timers have to do */ }

/** Calls `run` after `ms`. Returns a function that calls it off. */
export function later(ms: number, run: () => void): () => void {
  const id = ++count;
  const done = () => { waiting.delete(id); window.clearTimeout(timer); };
  const fire = () => { done(); run(); };
  const timer = window.setTimeout(fire, ms);
  waiting.set(id, fire);
  worker?.postMessage([id, ms]);
  return done;
}

export const sleep = (ms: number) => new Promise<void>(resolve => { later(ms, resolve); });

export function every(ms: number, run: () => void): () => void {
  let stop = () => {};
  const next = () => { stop = later(ms, () => { next(); run(); }); };
  next();
  return () => stop();
}
