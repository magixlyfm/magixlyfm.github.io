import React, { memo, useEffect, useMemo, useRef } from 'react';
import {
  Spring,
  normalScaleSpline, normalYSpline, normalGlowSpline,
  heldScaleSpline, heldYSpline,
  dotScaleSpline, dotYSpline, dotGlowSpline, dotOpacitySpline,
  createWordSprings, createHeldLetterSprings, createDotSprings,
  splitGraphemes, setStyleCached
} from './spicySpringEngine';
import type { ElementSprings } from './spicySpringEngine';
import type { LyricLine, LyricWord } from './types';
import { t } from './i18n';

export interface SongClock {
  /** Position in the song that can be heard right now, in seconds */
  time: number;
  /** How fast it moves: 0 while loading or paused */
  rate: number;
}

interface LyricsProps {
  songId: string;
  lines: LyricLine[];
  synced: boolean;
  loading: boolean;
  source: string;
  /** Read on every frame, so the page never has to be drawn again just because time passes */
  readClock: () => SongClock;
}

type CachedWord = { el: HTMLElement; isHeld: boolean; isPart: boolean; letters: HTMLElement[] };
/** The whole way of a gliding line, worked out ahead: where it is and how fast at every 1/60 s since `from`. */
type Path = { from: number; at: number[]; speed: number[] };
type CachedLine = {
  el: HTMLElement;
  dots: HTMLElement[];
  words: CachedWord[];
  bgWords: CachedWord[];
  start: number;
  end: number;
  top: number;
  height: number;
  goal: number;     // where the line is heading
  path: Path | null;
  glide: Animation | null;
  near: boolean;
  state: string;
  resting: boolean;
};

const ANCHOR = 0.38;        // the sung line sits this far down the stage
const EARLY = 0.2;          // the lines start moving this long before the next one is sung
const PACE = 0.62;          // how fast the lines glide
const STAGGER = 34;         // ms between the lines setting off
const BROWSE_PAUSE = 2600;  // after scrolling by hand the lyrics come back to the song

const springSetSettled = (sp: ElementSprings | undefined) =>
  !sp || (sp.scale.isSettled() && sp.y.isSettled() && sp.glow.isSettled() && (!sp.opacity || sp.opacity.isSettled()));

const animateWordCollection = (
  wordsList: LyricWord[],
  cachedWords: CachedWord[],
  idPrefix: string,
  springs: Map<string, ElementSprings>,
  t: number,
  dt: number,
  lineStateStr: 'active' | 'sung' | 'not-sung',
  snap: boolean,
  isBgCollection = false
): boolean => {
  let allSettled = true;
  const lineEffectivelyActive =
    lineStateStr === 'active' ||
    (isBgCollection && wordsList.length > 0 && lineStateStr !== 'sung' && wordsList.some(bw => t >= bw.start - 0.15));

  for (let w = 0; w < cachedWords.length; w++) {
    const cw = cachedWords[w];
    const wordObj = wordsList[w];
    if (!cw || !wordObj) continue;
    const sylEl = cw.el;
    const sylId = `${idPrefix}-${w}`;
    const wStart = wordObj.start;
    const nextWordObj = cw.isPart ? wordsList[w + 1] : undefined;
    const wEnd =
      nextWordObj && nextWordObj.start > wordObj.end && nextWordObj.start - wordObj.end <= 0.28
        ? nextWordObj.start
        : wordObj.end;
    const wDur = Math.max(0.03, wEnd - wStart);
    const wordState: 'active' | 'sung' | 'not-sung' =
      lineStateStr === 'sung'
        ? 'sung'
        : lineEffectivelyActive
          ? (t < wStart ? 'not-sung' : t >= wEnd ? 'sung' : 'active')
          : 'not-sung';
    const wp = wordState === 'active' ? Math.min(1, Math.max(0, (t - wStart) / wDur)) : wordState === 'sung' ? 1 : 0;

    if (!cw.isHeld) {
      let sp = springs.get(sylId);
      if (!sp) { sp = createWordSprings(); springs.set(sylId, sp); }
      sp.scale.setGoal(normalScaleSpline.at(wp), snap);
      sp.y.setGoal(normalYSpline.at(wp), snap);
      sp.glow.setGoal(normalGlowSpline.at(wp), snap);
      const sc = sp.scale.step(dt);
      const y = sp.y.step(dt);
      const gl = sp.glow.step(dt);
      setStyleCached(sylEl, 'transform', `translate3d(0, ${y.toFixed(4)}em, 0) scale(${sc.toFixed(4)})`);
      const fillProg = Math.min(1, Math.max(0, wp * 1.07));
      const gpVal = wordState === 'active' ? 67.5 * (1 - fillProg) : wordState === 'sung' ? 0 : 100;
      setStyleCached(sylEl, '--gp', `${gpVal.toFixed(2)}%`);
      const qAlpha = Math.max(0, Math.min(0.45, gl * 0.38));
      setStyleCached(sylEl, '--shadow-alpha', qAlpha.toFixed(2));
      if (sylEl.dataset.s !== wordState) {
        sylEl.dataset.s = wordState;
        sylEl.classList.toggle('syl-active', wordState === 'active');
        sylEl.classList.toggle('syl-past', wordState === 'sung');
        sylEl.classList.toggle('syl-future', wordState === 'not-sung');
      }
      if (!springSetSettled(sp)) allSettled = false;
    } else {
      let spG = springs.get(sylId);
      if (!spG) { spG = createWordSprings(); springs.set(sylId, spG); }
      spG.scale.setGoal(normalScaleSpline.at(wp), snap);
      spG.y.setGoal(normalYSpline.at(wp), snap);
      const gSc = spG.scale.step(dt);
      const gY = spG.y.step(dt);
      setStyleCached(sylEl, 'transform', `translate3d(0, ${gY.toFixed(4)}em, 0) scale(${gSc.toFixed(4)})`);
      if (!springSetSettled(spG)) allSettled = false;

      const numL = cw.letters.length;
      if (numL > 0) {
        const effEnd = wDur >= 1.0 ? Math.max(wStart + 0.35, wEnd - 0.06) : wEnd;
        const effDur = Math.max(0.08, effEnd - wStart);
        const letterDur = effDur / numL;
        let activeIdx = -1;
        let activeProg = 0;
        if (wordState === 'active') {
          for (let g = 0; g < numL; g++) {
            const lS = wStart + g * letterDur;
            const lE = lS + letterDur;
            if (t >= lS && t < lE) {
              activeIdx = g;
              activeProg = Math.min(1, Math.max(0, (t - lS) / letterDur));
              break;
            }
          }
        }
        const restScale = heldScaleSpline.at(wordState === 'sung' ? 1 : 0);
        const restY = heldYSpline.at(wordState === 'sung' ? 1 : 0);
        const restGlow = normalGlowSpline.at(wordState === 'sung' ? 1 : 0);

        for (let g = 0; g < numL; g++) {
          const lEl = cw.letters[g];
          const lKey = `${sylId}:${g}`;
          let spL = springs.get(lKey);
          if (!spL) { spL = createHeldLetterSprings(); springs.set(lKey, spL); }
          const lS = wStart + g * letterDur;
          const lE = lS + letterDur;
          const lState = wordState === 'active' ? (t < lS ? 'not-sung' : t >= lE ? 'sung' : 'active') : wordState;

          let gScale = restScale;
          let gYVal = restY;
          let gGlow = restGlow;
          if (wordState === 'active' && activeIdx !== -1) {
            const dist = Math.abs(g - activeIdx);
            const falloff = 1 / (1 + Math.pow(dist, 2.8));
            const glowFalloff = 1 / (1 + dist * 0.9);
            gScale += (heldScaleSpline.at(activeProg) - gScale) * falloff;
            gYVal += (heldYSpline.at(activeProg) - gYVal) * falloff;
            gGlow += (normalGlowSpline.at(activeProg) - gGlow) * glowFalloff;
          }
          if (wordState === 'active' && lState === 'not-sung') {
            gScale = heldScaleSpline.at(0);
            gYVal = heldYSpline.at(0);
            gGlow = 0;
          } else if (wordState === 'active' && lState === 'sung' && activeIdx === -1) {
            gGlow = 0;
          }
          spL.scale.setGoal(gScale, snap);
          spL.y.setGoal(gYVal, snap);
          spL.glow.setGoal(gGlow, snap);
          const cS = spL.scale.step(dt);
          const cY = spL.y.step(dt);
          const cG = spL.glow.step(dt);
          const lGp = wordState === 'sung' ? 0 : wordState === 'not-sung' ? 100 : lState === 'sung' ? 0 : lState === 'active' && g === activeIdx ? 67.5 * (1 - Math.min(1, activeProg * 1.07)) : 100;
          setStyleCached(lEl, '--gp', `${lGp.toFixed(2)}%`);
          setStyleCached(lEl, 'transform', `translate3d(0, ${(cY * 2).toFixed(4)}em, 0) scale(${cS.toFixed(4)})`);
          setStyleCached(lEl, '--shadow-alpha', Math.max(0, Math.min(0.95, cG * 1.4)).toFixed(2));
          if (lEl.dataset.s !== lState) {
            lEl.dataset.s = lState;
            lEl.classList.toggle('syl-active', lState === 'active');
            lEl.classList.toggle('syl-past', lState === 'sung');
            lEl.classList.toggle('syl-future', lState === 'not-sung');
          }
          if (!springSetSettled(spL)) allSettled = false;
        }
      }
    }
  }
  return allSettled;
};


const getLineEffectiveEnd = (lyr: LyricLine | undefined): number => {
  if (!lyr) return 0;
  let maxEnd = lyr.end || 0;
  if (lyr.words && lyr.words.length > 0) {
    for (let k = 0; k < lyr.words.length; k++) {
      const we = lyr.words[k].end || lyr.words[k].start;
      if (we > maxEnd) maxEnd = we;
    }
  }
  if (lyr.bgWords && lyr.bgWords.length > 0) {
    for (let k = 0; k < lyr.bgWords.length; k++) {
      const bwe = lyr.bgWords[k].end || lyr.bgWords[k].start;
      if (bwe > maxEnd) maxEnd = bwe;
    }
  }
  return maxEnd;
};


const QUICK = 0.13;   // anything shorter would light up in one blink

/**
 * The databases cut words into scraps: a lone comma, a space, "re|al|ly" with 0.04 s each. Such a scrap lights up
 * at once and then waits for the next one. Here scraps join the word they belong to and every word gets time to fill.
 */
function smoothWords(words: LyricWord[] | undefined, nextLine = Infinity): LyricWord[] | undefined {
  if (!words?.length) return words;
  const list: LyricWord[] = [];
  let lead = '';
  for (const w of words) {
    const text = w.text.replace(/[\s\u00a0]+/g, ' ');
    const last = list[list.length - 1];
    if (!/[\p{L}\p{N}]/u.test(text)) {
      if (last) last.text += text; else lead += text;
      continue;
    }
    const start = Math.max(w.start, last?.start ?? 0);
    list.push({ ...w, text: lead + text, start, end: Math.max(start, w.end) });
    lead = '';
  }
  if (!list.length) return words;

  const joined = (a: LyricWord | undefined, b: LyricWord | undefined) => Boolean(a && b && !a.text.endsWith(' ') && !b.text.startsWith(' '));
  for (let i = 0; i < list.length; i++) {
    const w = list[i];
    if (w.end - w.start >= QUICK) continue;
    if (joined(w, list[i + 1])) {
      const next = list[i + 1];
      list.splice(i, 2, { ...next, text: w.text + next.text, start: w.start, end: Math.max(w.end, next.end) });
      i--;
    } else if (joined(list[i - 1], w)) {
      const before = list[i - 1];
      list.splice(i - 1, 2, { ...before, text: before.text + w.text, end: Math.max(before.end, w.end) });
      i--;
    }
  }
  return list.map((w, i) => {
    const next = list[i + 1];
    let end = w.end;
    if (next && next.start > end) end = next.start - end < 0.35 ? next.start : Math.max(end, Math.min(next.start, w.start + 0.4));
    // The databases often cut the last word short. It may ring on a little into the next line.
    if (!next) end = Math.max(end, Math.min(w.start + Math.min(0.62, 0.3 + 0.045 * w.text.trim().length), nextLine + 0.3));
    return { ...w, end: Math.max(end, w.start + QUICK) };
  });
}

const isDots = (l: LyricLine | undefined) => Boolean(l && (l.isCountdown || l.isDotLine));

const renderWordRun = (wordsArr: LyricWord[], idPrefix: string) => {
  type Item = { word: LyricWord; idx: number; letters?: string[] };
  const groups: { items: Item[]; spaceAfter: boolean }[] = [];
  let cur: Item[] = [];
  wordsArr.forEach((w, idx) => {
    const raw = w.text;
    const trimmed = raw.trim();
    const dur = Math.max(0.08, w.end - w.start);
    const isHeld = dur >= 1.0 && trimmed.length >= 2;
    const letters = isHeld ? splitGraphemes(trimmed) : undefined;
    cur.push({ word: w, idx, letters });
    const isLast = idx === wordsArr.length - 1;
    const nextRaw = !isLast ? wordsArr[idx + 1].text : '';
    const hasSpace = raw.endsWith(' ') || nextRaw.startsWith(' ') || raw.includes(' ');
    if (hasSpace || isLast) {
      groups.push({ items: cur, spaceAfter: hasSpace && !isLast });
      cur = [];
    }
  });
  if (cur.length > 0) groups.push({ items: cur, spaceAfter: false });

  const renderTok = (item: Item, isPart: boolean) => {
    const sylId = `${idPrefix}-${item.idx}`;
    const trimmed = item.word.text.trim();
    if (item.letters && item.letters.length > 0) {
      return (
        <span
          key={sylId}
          id={sylId}
          data-held="true"
          className={`letter-group ${isPart ? 'part-of-word' : ''}`}
        >
          {item.letters.map((ch, li) => (
            <span key={`${sylId}:${li}`} className={`letter-wrap ${ch.trim().length === 0 ? 'space-letter' : ''}`}>
              {ch}
            </span>
          ))}
        </span>
      );
    }
    return (
      <span
        key={sylId}
        id={sylId}
        data-held="false"
        className={`syl-wrap ${isPart ? 'part-of-word' : ''}`}
      >
        {trimmed}
      </span>
    );
  };

  return groups.map((grp, gi) => (
    <React.Fragment key={gi}>
      {grp.items.length === 1 ? (
        renderTok(grp.items[0], false)
      ) : (
        <span className="word-group">
          {grp.items.map((it, mIdx) => renderTok(it, mIdx < grp.items.length - 1))}
        </span>
      )}
      {grp.spaceAfter && ' '}
    </React.Fragment>
  ));
};


/**
 * Synced lyrics. React builds the words once per song; everything that moves is written straight to the elements,
 * and only as transforms, opacity and the fill of the words, so no frame has to lay out the page again.
 */
export const Lyrics = memo(function Lyrics({ songId, lines: given, synced, loading, source, readClock }: LyricsProps) {
  const lines = useMemo(() => given.map((l, i) => (isDots(l) ? l : { ...l, words: smoothWords(l.words, given[i + 1]?.start), bgWords: smoothWords(l.bgWords, given[i + 1]?.start) })), [given]);
  const stageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !synced || lines.length === 0) return;

    const springs = new Map<string, ElementSprings>();
    const collect = (list: LyricWord[] | undefined, prefix: string): CachedWord[] => (list || []).flatMap((_, w) => {
      const el = document.getElementById(`${prefix}-${w}`);
      if (!el) return [];
      const isHeld = el.dataset.held === 'true';
      return [{ el, isHeld, isPart: el.classList.contains('part-of-word'), letters: isHeld ? Array.from(el.getElementsByClassName('letter-wrap')) as HTMLElement[] : [] }];
    });
    const cache: CachedLine[] = lines.map((l, i) => ({
      el: document.getElementById(`fm-line-${i}`)!,
      dots: isDots(l) ? Array.from(document.querySelectorAll<HTMLElement>(`#fm-line-${i} .spicy-dot`)) : [],
      words: collect(l.words, `fm-syl-${i}`),
      bgWords: collect(l.bgWords, `fm-bg-syl-${i}`),
      start: l.start,
      end: getLineEffectiveEnd(l) || (lines[i + 1]?.start ?? l.start + 5),
      top: 0,
      height: 0,
      goal: 0,
      path: null,
      glide: null,
      near: true,
      state: '',
      resting: false
    }));

    let stageHeight = 0;
    let dotRoom = 0;
    let camera = 0;
    let snapNext = true;
    const measure = () => {
      stageHeight = stage.clientHeight;
      dotRoom = Math.min(56, Math.max(46, window.innerWidth * 0.043)) + 26;
      for (const c of cache) { c.top = c.el.offsetTop; c.height = c.el.offsetHeight; }
      snapNext = true;
    };
    measure();
    // The width of the page or the font changed: the lines are elsewhere now
    let measuring = 0;
    const resized = new ResizeObserver(() => { cancelAnimationFrame(measuring); measuring = requestAnimationFrame(measure); });
    resized.observe(stage);
    void document.fonts?.ready.then(measure);

    let browse = 0;
    let browsedAt = -Infinity;
    const browseBy = (by: number) => {
      const last = cache[cache.length - 1];
      if (!last) return;
      browse = Math.max(-camera - stageHeight * 0.2, Math.min(last.top - camera, browse + by));
      browsedAt = performance.now();
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      browseBy(e.deltaMode === 1 ? e.deltaY * 32 : e.deltaY);
    };
    stage.addEventListener('wheel', onWheel, { passive: false });
    // A finger moves the lyrics with it, and a flick sends them on
    let finger: { id: number; y: number; at: number; speed: number } | null = null;
    const onDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' || finger) return;
      finger = { id: e.pointerId, y: e.clientY, at: e.timeStamp, speed: 0 };
      stage.setPointerCapture(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      if (finger?.id !== e.pointerId) return;
      const by = finger.y - e.clientY;
      const took = Math.max(1, e.timeStamp - finger.at);
      finger = { id: finger.id, y: e.clientY, at: e.timeStamp, speed: finger.speed * 0.6 + (by / took) * 0.4 };
      if (by) browseBy(by);
    };
    const onUp = (e: PointerEvent) => {
      if (finger?.id !== e.pointerId) return;
      if (e.type === 'pointerup' && e.timeStamp - finger.at < 60 && Math.abs(finger.speed) > 0.25) browseBy(finger.speed * 260);
      finger = null;
    };
    stage.addEventListener('pointerdown', onDown);
    stage.addEventListener('pointermove', onMove);
    stage.addEventListener('pointerup', onUp);
    stage.addEventListener('pointercancel', onUp);

    // The graphics card moves the lines on its own from start to end (Web Animations), so nothing the page does
    // meanwhile can make them stutter. The path is the spring's, worked out ahead.
    const whereIs = (c: CachedLine, now: number): [number, number] => {
      const p = c.path;
      if (!p) return [c.goal, 0];
      const k = Math.max(0, (now - p.from) * 0.06);
      const i = Math.floor(k);
      if (i >= p.at.length - 1) return [c.goal, 0];
      return [p.at[i] + (p.at[i + 1] - p.at[i]) * (k - i), p.speed[i] + (p.speed[i + 1] - p.speed[i]) * (k - i)];
    };
    const isMoving = (c: CachedLine, now: number) => Boolean(c.path) && Math.abs(whereIs(c, now)[0] - c.goal) > 0.4;
    // A line that is still on its way keeps moving until its turn comes, and then bends smoothly to the new goal
    const glide = (c: CachedLine, goal: number, now: number, wait: number, pace: number) => {
      const at: number[] = [];
      const speed: number[] = [];
      const waits = Math.round(wait * 0.06);
      for (let i = 0; i < waits; i++) { const [y, v] = whereIs(c, now + i / 0.06); at.push(y); speed.push(v); }
      const [y, v] = whereIs(c, now + waits / 0.06);
      const spring = new Spring(y, PACE * pace, 1);
      spring.velocity = v;
      spring.setGoal(goal);
      for (let steps = 0; steps < 170; steps++) {
        at.push(spring.position);
        speed.push(spring.velocity);
        if (Math.abs(spring.position - goal) < 0.05 && Math.abs(spring.velocity) < 1) break;
        spring.step(1 / 60);
      }
      at.push(goal);
      speed.push(0);
      const before = c.glide;
      c.goal = goal;
      c.path = { from: now, at, speed };
      c.glide = c.el.animate(at.map(p => ({ transform: `translate3d(0, ${(-p).toFixed(3)}px, 0)` })), { duration: (at.length - 1) / 0.06, fill: 'both' });
      // Without this the browser starts it a frame or two later, and the line would stop for that long
      c.glide.startTime = now;
      before?.cancel();
    };
    const jumpTo = (c: CachedLine, goal: number) => {
      c.goal = goal;
      c.path = null;
      c.glide?.cancel();
      c.glide = null;
      c.el.style.transform = `translate3d(0, ${(-goal).toFixed(2)}px, 0)`;
    };

    let raf = 0;
    let last = performance.now();
    let time = readClock().time;
    let shown = time;
    let focus = -1;

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const passed = Math.max(0, (now - last) / 1000);
      const dt = Math.min(0.05, passed);
      last = now;

      // The browser reports the position of the sound in steps. The lyrics run on their own even clock
      // and only drift towards it, at most 6 % faster or slower, which nobody can see
      // (more only while catching up after tuning in).
      const clock = readClock();
      const off = clock.time - (time + passed * clock.rate);
      if (clock.rate === 0 || Math.abs(off) > 0.6) time = clock.time;
      else time += passed * clock.rate + Math.sign(off) * Math.min(Math.abs(off), passed * (Math.abs(off) > 0.15 ? 0.35 : Math.min(0.06, Math.abs(off) * 1.5)));
      const t = time;
      const jumped = snapNext || Math.abs(t - shown) > 1.2;
      const snap = jumped || clock.rate === 0;
      shown = t;
      snapNext = false;

      // Which line to look at: stay with a line until it is sung to the end, then go to the newest one
      let newest = -1;
      let started = -1;
      for (let i = 0; i < cache.length; i++) {
        if (cache[i].start <= t) started = i;
        if (cache[i].start <= t + EARLY) newest = i; else break;
      }
      let want = Math.max(0, newest);
      if (!jumped && focus >= 0 && focus < newest && !isDots(lines[focus])) {
        const next = cache[newest];
        const singing = t + EARLY < cache[focus].end;
        if (singing && cache[focus].end - next.start > EARLY + 0.12) want = focus;
      }
      const moved = want !== focus;
      if (moved) {
        if (focus >= 0) cache[focus].el.classList.remove('lyric-focus');
        cache[want].el.classList.add('lyric-focus');
        focus = want;
      }
      if (moved || jumped) camera = cache[focus].top + cache[focus].height / 2 - stageHeight * ANCHOR;

      const byHand = now - browsedAt < BROWSE_PAUSE;
      if (!byHand && browse !== 0) browse = 0;
      const open = isDots(lines[focus]) ? focus : -1;

      for (let i = 0; i < cache.length; i++) {
        const c = cache[i];
        // The dots take no room until their turn comes; then the lines below make way for them
        const goal = camera + browse - (open < 0 || i < open ? 0 : i === open ? dotRoom / 2 : dotRoom);
        // Lines set off one after another, from the top of the stage down
        if (c.goal !== goal) {
          const from = c.top - whereIs(c, now)[0];
          const to = c.top - goal;
          const seen = (y: number) => y < stageHeight + 80 && y + c.height > -80;
          if (jumped || (!seen(from) && !seen(to) && !isMoving(c, now))) jumpTo(c, goal);
          else glide(c, goal, now, byHand ? 0 : Math.max(0, Math.min(9, i - focus + 1)) * STAGGER, byHand ? 2.4 : 1);
        }
        const at = c.top - c.goal;
        const visible = at < stageHeight + 160 && at + c.height > -160;
        // Lines far off the stage are not drawn at all
        const near = at < stageHeight * 1.8 && at + c.height > -stageHeight * 0.8;
        if (near !== c.near) { c.near = near; c.el.style.visibility = near ? '' : 'hidden'; }

        // Words of lines about to be sung are handed to the graphics card early and taken back late, and only while
        // the line stands still: it is drawn anew then, and in motion that would show as a twitch
        const ahead = i >= focus && i <= focus + 2;
        const layered = c.el.classList.contains('lyric-near');
        if (ahead !== layered && (i === focus || (ahead ? !isMoving(c, now) : !visible || (c.resting && !isMoving(c, now))))) c.el.classList.toggle('lyric-near', ahead);

        const line = lines[i];
        const dots = isDots(line);
        const singing = t >= c.start && t < c.end;
        const state = dots
          ? (singing ? 'active' : t >= c.end ? 'sung' : 'not-sung')
          : singing || i === started || (c.state === 'active' && !c.resting && !jumped && t < c.end + 0.65) ? 'active' : i <= started ? 'sung' : 'not-sung';
        if (state !== c.state) {
          c.state = state;
          c.resting = false;
          c.el.classList.toggle('lyric-active', state === 'active');
          c.el.classList.toggle('lyric-past', state === 'sung');
          c.el.classList.toggle('lyric-future', state === 'not-sung');
        }
        if (dots) {
          const long = Math.max(0.5, c.end - c.start);
          const show = state === 'active' && t <= c.end - Math.min(0.54, long * 0.34);
          if (c.el.dataset.dotOpen !== String(show)) c.el.dataset.dotOpen = String(show);
        }
        const bgOn = !dots && state !== 'sung' && Boolean(line.bgWords?.some(w => t >= w.start - 0.15));
        if (line.bgWords?.length) c.el.classList.toggle('lyric-bg-active', bgOn);

        if (state !== 'active' && !bgOn && c.resting && !jumped) continue;
        const still = snap || !visible;
        let settled = true;
        if (dots) {
          c.dots.forEach((dot, d) => {
            const w = line.words?.[d];
            if (!w) return;
            const p = Math.min(1, Math.max(0, (t - w.start) / Math.max(0.08, w.end - w.start)));
            const key = `dot-${i}-${d}`;
            let sp = springs.get(key);
            if (!sp) { sp = createDotSprings(); springs.set(key, sp); }
            sp.scale.setGoal(dotScaleSpline.at(p), still);
            sp.y.setGoal(dotYSpline.at(p), still);
            sp.glow.setGoal(dotGlowSpline.at(p), still);
            sp.opacity!.setGoal(dotOpacitySpline.at(p), still);
            const y = sp.y.step(dt), size = sp.scale.step(dt);
            setStyleCached(dot, '--shadow-alpha', Math.min(0.85, sp.glow.step(dt) * 0.85).toFixed(2));
            setStyleCached(dot, 'transform', `translate3d(0, calc(var(--line-size, 3.2rem) * ${y.toFixed(4)}), 0) scale(${size.toFixed(4)})`);
            setStyleCached(dot, 'opacity', sp.opacity!.step(dt).toFixed(3));
            if (!springSetSettled(sp)) settled = false;
          });
        } else {
          if (line.words && !animateWordCollection(line.words, c.words, `fm-syl-${i}`, springs, t, dt, state as 'active', still)) settled = false;
          if (line.bgWords && !animateWordCollection(line.bgWords, c.bgWords, `fm-bg-syl-${i}`, springs, t, dt, state as 'active', still, true)) settled = false;
        }
        c.resting = state !== 'active' && settled;
      }
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      cancelAnimationFrame(measuring);
      resized.disconnect();
      stage.removeEventListener('wheel', onWheel);
      stage.removeEventListener('pointerdown', onDown);
      stage.removeEventListener('pointermove', onMove);
      stage.removeEventListener('pointerup', onUp);
      stage.removeEventListener('pointercancel', onUp);
      for (const c of cache) c.glide?.cancel();
    };
  }, [lines, synced, readClock]);

  if (loading || lines.length === 0) {
    return (
      <div className="lyric-stage lyric-empty">
        {!loading && <p>{t('K téhle písničce text nemáme. Užij si hudbu.')}</p>}
      </div>
    );
  }
  if (!synced) {
    return (
      <div className="lyric-stage lyric-plain" key={songId}>
        {lines.map((l, i) => <p key={i}>{l.text}</p>)}
        <small>{t('Text: {x}', { x: source })}</small>
      </div>
    );
  }
  return (
    <div ref={stageRef} className="lyric-stage" key={songId}>
      {lines.map((line, i) => {
        const duet = Boolean(line.isDuet || (isDots(line) && lines[i + 1]?.isDuet));
        return (
          <div
            key={i}
            id={`fm-line-${i}`}
            className={`lyric-line${isDots(line) ? ' dot-line' : ''}${duet ? ' lyric-duet' : ''}${line.isBG ? ' lyric-bg' : ''}${line.words?.length && line.bgWords?.length ? ' lyric-has-bg' : ''}`}
          >
            {isDots(line) ? (
              <div className="dot-group">{(line.words?.length ? line.words : [0, 1, 2]).map((_, d) => <span key={d} className="spicy-dot" />)}</div>
            ) : line.words?.length ? (
              <>
                <span className="lyric-main-text">{renderWordRun(line.words, `fm-syl-${i}`)}</span>
                {Boolean(line.bgWords?.length) && <div className="lyric-bg-subrow">{renderWordRun(line.bgWords!, `fm-bg-syl-${i}`)}</div>}
              </>
            ) : (
              <span>{line.text}</span>
            )}
          </div>
        );
      })}
    </div>
  );
});
