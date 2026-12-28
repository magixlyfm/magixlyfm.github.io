/**
 * Official Spicy Lyrics & AMLL Spring Animation Engine
 * Ported directly from tool.spicylyrics.org (Fraktality spr.lua & Cubic Splines)
 */

const EPS = 1e-5;

export class Spring {
  goal: number;
  position: number;
  velocity: number = 0;
  frequency: number;
  damping: number;

  constructor(initial: number, frequency: number, damping: number) {
    this.frequency = frequency;
    this.damping = damping;
    this.goal = initial;
    this.position = initial;
  }

  setGoal(goal: number, snap: boolean = false): void {
    this.goal = goal;
    if (snap) {
      this.position = goal;
      this.velocity = 0;
    }
  }

  isSettled(): boolean {
    return Math.abs(this.position - this.goal) < 1e-4 && Math.abs(this.velocity) < 0.001;
  }

  step(dt: number): number {
    const t = Math.min(Math.max(dt, 0), 0.1);
    const e = this.frequency * 2 * Math.PI;
    const i = this.damping;
    const o = this.position - this.goal;

    if (i === 1) {
      // Critically damped
      const r = Math.exp(-e * t);
      const a = t * r;
      this.position = o * (r + a * e) + this.velocity * a + this.goal;
      this.velocity = this.velocity * (r - a * e) - o * a * e * e;
    } else if (i < 1) {
      // Underdamped (natural bounce)
      const r = Math.exp(-i * e * t);
      const a = Math.sqrt(1 - i * i);
      const l = Math.cos(t * e * a);
      const h = Math.sin(t * e * a);
      const c = a > EPS ? h / a : t * e;
      const u = e * a > EPS ? h / (e * a) : t;
      this.position = (o * (l + c * i) + this.velocity * u) * r + this.goal;
      this.velocity = (this.velocity * (l - c * i) - o * c * e) * r;
    } else {
      // Overdamped
      const r = Math.sqrt(i * i - 1);
      const a = -e * (i + r);
      const l = -e * (i - r);
      const h = (this.velocity - o * a) / (2 * e * r);
      const c = Math.exp(a * t) * (o - h);
      this.position = c + h * Math.exp(l * t) + this.goal;
      this.velocity = c * a + h * Math.exp(l * t) * l;
    }

    return this.position;
  }
}

export class Spline {
  xs: number[];
  a: number[];
  b: number[] = [];
  c: number[] = [];
  d: number[] = [];

  constructor(points: [number, number][]) {
    this.xs = points.map(([x]) => x);
    this.a = points.map(([, y]) => y);
    const n = points.length - 1;
    const h = Array.from({ length: n }, (_, i) => this.xs[i + 1] - this.xs[i]);
    const alpha = Array.from({ length: n }, () => 0);

    for (let i = 1; i < n; i++) {
      alpha[i] = (3 / h[i]) * (this.a[i + 1] - this.a[i]) - (3 / h[i - 1]) * (this.a[i] - this.a[i - 1]);
    }

    const l = Array.from({ length: n + 1 }, () => 0);
    const mu = Array.from({ length: n + 1 }, () => 0);
    const z = Array.from({ length: n + 1 }, () => 0);
    l[0] = 1;

    for (let i = 1; i < n; i++) {
      l[i] = 2 * (this.xs[i + 1] - this.xs[i - 1]) - h[i - 1] * mu[i - 1];
      mu[i] = h[i] / l[i];
      z[i] = (alpha[i] - h[i - 1] * z[i - 1]) / l[i];
    }

    l[n] = 1;
    this.c[n] = 0;

    for (let j = n - 1; j >= 0; j--) {
      this.c[j] = z[j] - mu[j] * this.c[j + 1];
      this.b[j] = (this.a[j + 1] - this.a[j]) / h[j] - (h[j] * (this.c[j + 1] + 2 * this.c[j])) / 3;
      this.d[j] = (this.c[j + 1] - this.c[j]) / (3 * h[j]);
    }
  }

  at(x: number): number {
    let i = this.xs.length - 2;
    for (let j = 0; j < this.xs.length - 1; j++) {
      if (x < this.xs[j + 1]) {
        i = j;
        break;
      }
    }
    const dx = x - this.xs[i];
    return this.a[i] + this.b[i] * dx + this.c[i] * dx ** 2 + this.d[i] * dx ** 3;
  }
}

// Exact Spicy Lyrics (tool.spicylyrics.org) Spline curves & Spring parameters
export const normalScaleSpline = new Spline([[0, 0.95], [0.7, 1.0505], [1, 1]]);
export const normalYSpline = new Spline([[0, 0.01], [0.9, -1 / 60], [1, 0]]);
export const normalGlowSpline = new Spline([[0, 0], [0.15, 1], [0.6, 1], [1, 0]]);

export const heldScaleSpline = new Spline([[0, 0.95], [0.7, 1.175], [1, 1]]);
export const heldYSpline = new Spline([[0, 0.01], [0.9, -1 / 56], [1, 0]]);

export const dotScaleSpline = new Spline([[0, 0.75], [0.7, 1.05], [1, 1]]);
export const dotYSpline = new Spline([[0, 0], [0.9, -0.12], [1, 0]]);
export const dotGlowSpline = new Spline([[0, 0], [0.6, 1], [1, 1]]);
export const dotOpacitySpline = new Spline([[0, 0.35], [0.6, 1], [1, 1]]);

export const easeSinOut = (progress: number): number =>
  Math.sin((Math.PI * Math.min(1, Math.max(0, progress))) / 2);

export type ElementSprings = {
  scale: Spring;
  y: Spring;
  x?: Spring;
  glow: Spring;
  opacity?: Spring;
};

export function createWordSprings(): ElementSprings {
  return {
    scale: new Spring(0.95, 0.88, 0.72),
    y: new Spring(0.01, 1.10, 0.68),
    glow: new Spring(0, 1.10, 0.68)
  };
}

export function createHeldLetterSprings(): ElementSprings {
  return {
    scale: new Spring(0.95, 0.88, 0.72),
    y: new Spring(0.01, 1.10, 0.68),
    glow: new Spring(0, 1.10, 0.68)
  };
}

export function createDotSprings(): ElementSprings {
  return {
    scale: new Spring(0.75, 0.70, 0.60),
    y: new Spring(0, 1.25, 0.40),
    glow: new Spring(0, 1.00, 0.50),
    opacity: new Spring(0.35, 1.00, 0.50)
  };
}

const _styleWriteCache = new WeakMap<HTMLElement, Record<string, string>>();

/**
 * Skip redundant DOM style mutations when computed CSS string hasn't changed,
 * keeping 120fps frame pacing free of Chromium style/recalc spikes.
 */
export function setStyleCached(el: HTMLElement, prop: string, val: string): void {
  let cache = _styleWriteCache.get(el);
  if (!cache) {
    cache = {};
    _styleWriteCache.set(el, cache);
  }
  if (cache[prop] === val) return;
  cache[prop] = val;
  if (prop.charCodeAt(0) === 45) {
    el.style.setProperty(prop, val);
  } else {
    (el.style as any)[prop] = val;
  }
}

const segmenter = typeof Intl !== 'undefined' && (Intl as any).Segmenter
  ? new (Intl as any).Segmenter(undefined, { granularity: 'grapheme' })
  : null;

export function splitGraphemes(str: string): string[] {
  if (segmenter) {
    return Array.from(segmenter.segment(str), (s: any) => s.segment);
  }
  return Array.from(str);
}
