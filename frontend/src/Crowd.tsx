import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent, ReactNode } from 'react';
import { AudioWaveform, CalendarRange, CarFront, Disc3, Guitar, Heart, MapPin, MicVocal, Music, Shuffle, SkipForward, ThumbsDown, ThumbsUp, TrendingDown, TrendingUp, ListMusic } from 'lucide-react';
import type { Choice, Poll, Reactions as Counts } from './types';
import { inside, t, useLang } from './i18n';

export type Kind = 'like' | 'dislike';

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const SOFT = 'cubic-bezier(0.16, 1, 0.3, 1)';

/** A number that rolls up or down to its new value, and makes room for itself when it appears. */
export function Roll({ n }: { n: number }) {
  const [shown, setShown] = useState<{ now: number; before: number | null; turn: number }>({ now: n, before: null, turn: 0 });
  if (shown.now !== n) setShown({ now: n, before: shown.now, turn: shown.turn + 1 });
  const way = shown.before === null ? '' : shown.now > shown.before ? 'up' : 'down';
  return (
    <span className="fm-roll" data-empty={shown.now === 0}>
      <span>
        <b key={shown.turn} data-in={way || undefined}>{shown.now || ''}</b>
        {shown.before !== null && <b key={`b${shown.turn}`} data-out={way} aria-hidden="true">{shown.before || ''}</b>}
      </span>
    </span>
  );
}

/** Small pieces that fly from the middle of `host`, or (inwards) are drawn back into it. */
export function sparks(host: HTMLElement, { n, from, to, spread, fall, inwards }: { n: number; from: number; to: number; spread: [number, number]; fall: number; inwards?: boolean }) {
  for (let i = 0; i < n; i++) {
    const s = document.createElement('span');
    const angle = (spread[0] + (spread[1] - spread[0]) * ((i + Math.random() * 0.7) / n)) * Math.PI / 180;
    const far = to * (0.6 + Math.random() * 0.5);
    const size = 3 + Math.random() * 4;
    s.style.cssText = `width:${size}px;height:${i % 3 ? size : size * 2.4}px;margin:${-size / 2}px`;
    host.append(s);
    const at = (r: number, down: number, scale: number) => `translate(${Math.cos(angle) * r}px, ${Math.sin(angle) * r + down}px) rotate(${angle + Math.PI / 2}rad) scale(${scale})`;
    const path = inwards
      ? [{ transform: at(far, 0, 0), opacity: 0 }, { transform: at(far * 0.75, 0, 1), opacity: 1, offset: 0.35 }, { transform: at(from, 0, 0.2), opacity: 0 }]
      : [{ transform: at(from, 0, 0.3), opacity: 1 }, { transform: at(far * 0.85, fall * 0.25, 1), opacity: 1, offset: 0.45 }, { transform: at(far, fall, 0), opacity: 0 }];
    s.animate(path, { duration: (inwards ? 380 : 650) + Math.random() * 250, easing: inwards ? 'ease-in' : 'cubic-bezier(0.15, 0.7, 0.4, 1)', fill: 'both' }).finished.then(() => s.remove(), () => s.remove());
  }
}

function ring(host: HTMLElement) {
  const r = document.createElement('i');
  host.append(r);
  r.animate([{ transform: 'scale(0.25)', opacity: 0.9 }, { transform: 'scale(1)', opacity: 0 }], { duration: 620, easing: SOFT, fill: 'both' }).finished.then(() => r.remove(), () => r.remove());
}

const MOVES: Record<Kind, Record<'on' | 'off', Keyframe[]>> = {
  like: {
    // Crouches, jumps with a swing, lands and settles
    on: [
      { transform: 'none', easing: 'ease-out' },
      { transform: 'translateY(3px) rotate(14deg) scale(0.74)', offset: 0.15, easing: SOFT },
      { transform: 'translateY(-14px) rotate(-24deg) scale(1.45)', offset: 0.42, easing: 'ease-in-out' },
      { transform: 'translateY(2px) rotate(8deg) scale(0.92)', offset: 0.66, easing: 'ease-in-out' },
      { transform: 'translateY(-1px) rotate(-3deg) scale(1.05)', offset: 0.83, easing: 'ease-in-out' },
      { transform: 'none' }
    ],
    // Lets go: sinks to the side and swings back
    off: [
      { transform: 'none', easing: 'ease-out' },
      { transform: 'translateY(5px) rotate(26deg) scale(0.84)', offset: 0.36, easing: 'ease-in-out' },
      { transform: 'translateY(-1px) rotate(-7deg) scale(1.02)', offset: 0.7, easing: 'ease-in-out' },
      { transform: 'none' }
    ]
  },
  dislike: {
    // Is lifted and falls with all its weight
    on: [
      { transform: 'none', easing: 'ease-out' },
      { transform: 'translateY(-9px) rotate(-16deg) scale(1.16)', offset: 0.27, easing: 'cubic-bezier(0.6, 0, 0.9, 0.4)' },
      { transform: 'translateY(7px) rotate(7deg) scale(1.16, 0.8)', offset: 0.46, easing: 'ease-out' },
      { transform: 'translateY(-3px) rotate(-5deg) scale(0.98, 1.06)', offset: 0.66, easing: 'ease-in-out' },
      { transform: 'translateY(1px) rotate(2deg)', offset: 0.84, easing: 'ease-in-out' },
      { transform: 'none' }
    ],
    off: [
      { transform: 'none', easing: 'ease-out' },
      { transform: 'translateY(-6px) rotate(-22deg) scale(0.88)', offset: 0.38, easing: 'ease-in-out' },
      { transform: 'translateY(1px) rotate(6deg) scale(1.02)', offset: 0.72, easing: 'ease-in-out' },
      { transform: 'none' }
    ]
  }
};

/** Thumbs up and down for the song on air. One highlight glides between them, or drains away when it is taken back. */
export function Reactions({ counts, shown, onReact }: { counts?: Counts; shown: boolean; onReact: (kind: Kind, now: Kind | null) => void }) {
  // What was pressed counts at once, without waiting for the radio's answer
  const [wish, setWish] = useState<{ mine: Kind | null } | null>(null);
  const theirs = counts?.mine ?? null;
  const mine = wish ? wish.mine : theirs;
  useEffect(() => { if (wish && wish.mine === theirs) setWish(null); }, [wish, theirs]);
  useEffect(() => {
    if (!wish) return;
    const timer = window.setTimeout(() => setWish(null), 2500);
    return () => window.clearTimeout(timer);
  }, [wish]);

  // The highlight comes up in place, but glides from one thumb to the other
  const place = useRef<{ mine: Kind | null; at: number; glide: boolean }>({ mine: null, at: 0, glide: false });
  if (place.current.mine !== mine) place.current = { mine, at: mine ? (mine === 'like' ? 0 : 1) : place.current.at, glide: place.current.mine !== null };

  const box = useRef<HTMLDivElement>(null);
  const part = (kind: Kind, what: string) => box.current?.querySelector<HTMLElement>(`[data-kind='${kind}'] ${what}`);
  const move = (kind: Kind, way: 'on' | 'off') => {
    const thumb = part(kind, '.fm-jump');
    const host = part(kind, '.fm-sparks');
    if (!thumb || !host || calm()) return;
    thumb.getAnimations().filter(a => !(a instanceof CSSTransition)).forEach(a => a.cancel());
    thumb.animate(MOVES[kind][way], { duration: way === 'on' ? 820 : 620 });
    if (way === 'off') { sparks(host, { n: 7, from: 3, to: 30, spread: [0, 360], fall: 0, inwards: true }); return; }
    if (kind === 'like') {
      window.setTimeout(() => { ring(host); sparks(host, { n: 16, from: 12, to: 52, spread: [-200, 20], fall: 22 }); }, 190);
    } else {
      window.setTimeout(() => {
        sparks(host, { n: 10, from: 10, to: 34, spread: [5, 175], fall: 12 });
        box.current?.animate([{ transform: 'none' }, { transform: 'translateY(4px)', offset: 0.25 }, { transform: 'translateY(-1px)', offset: 0.6 }, { transform: 'none' }], { duration: 340, easing: 'ease-out' });
      }, 360);
    }
  };
  const press = (kind: Kind) => {
    const now = mine === kind ? null : kind;
    if (mine && mine !== kind) move(mine, 'off');
    move(kind, now ? 'on' : 'off');
    setWish({ mine: now });
    onReact(kind, now);
  };
  const button = (kind: Kind, all: number, label: string) => {
    const n = Math.max(0, all + Number(mine === kind) - Number(theirs === kind));
    const Icon = kind === 'like' ? ThumbsUp : ThumbsDown;
    return (
      <button type="button" className="fm-react" data-kind={kind} aria-pressed={mine === kind} aria-label={n ? t('{x}, celkem {n}', { x: label, n }) : label} title={mine === kind ? t('Vzít zpátky') : label} tabIndex={shown ? 0 : -1} onClick={() => press(kind)}>
        <span className="fm-thumb" aria-hidden="true"><span className="fm-jump"><Icon size={21} /><Icon size={21} fill="currentColor" className="full" /></span></span>
        <span className="fm-sparks" aria-hidden="true" />
        <Roll n={n} />
      </button>
    );
  };
  const { at, glide } = place.current;
  return (
    <div ref={box} className="fm-reactions" data-shown={shown} aria-hidden={!shown} role="group" aria-label={t('Jak se ti písnička líbí')}>
      <span className="fm-pill" data-on={mine !== null} data-glide={glide} style={{ '--at': at } as CSSProperties} aria-hidden="true"><i /></span>
      {button('like', counts?.likes ?? 0, t('Líbí se mi'))}
      {button('dislike', counts?.dislikes ?? 0, t('Nelíbí se mi'))}
    </div>
  );
}

/** One highlight that glides along with the pointer over the rows of a list, so no colours blink from row to row. */
export function Glide({ children }: { children: ReactNode }) {
  const light = useRef<HTMLDivElement>(null);
  const on = useRef<boolean>(false);
  const follow = (e: PointerEvent) => {
    const el = light.current;
    const row = (e.target as Element).closest?.('li');
    if (!el || !row || e.pointerType === 'touch') return;
    if (!on.current) el.style.transition = 'opacity 0.3s';
    el.style.transform = `translateY(${row.offsetTop}px)`;
    el.style.height = `${row.offsetHeight}px`;
    if (!on.current) { void el.offsetHeight; el.style.transition = ''; el.style.opacity = '1'; on.current = true; }
  };
  const leave = () => { on.current = false; if (light.current) light.current.style.opacity = '0'; };
  return <div className="fm-glide" onPointerMove={follow} onPointerLeave={leave}><div ref={light} aria-hidden="true" />{children}</div>;
}

/** Your choice in a list: an empty ring, and a tick that draws itself. */
export function Mark({ on }: { on: boolean }) {
  return <svg className="fm-mark" data-on={on} viewBox="0 0 24 24" width="22" height="22" role={on ? 'img' : undefined} aria-label={on ? t('Tvůj hlas') : undefined} aria-hidden={!on}><circle cx="12" cy="12" r="10" /><circle className="full" cx="12" cy="12" r="11" /><path d="m7.5 12.4 3.1 3.1 6-6.4" pathLength="1" /></svg>;
}

/** The picture behind everything answers too: it swells with a like and sinks with a dislike. */
export function pulse(kind: Kind) {
  const el = document.querySelector('.fm-bg');
  if (!el || calm() || document.hidden) return;
  el.animate(kind === 'like'
    ? [{ scale: 1 }, { scale: 1.028, offset: 0.3, easing: 'ease-in-out' }, { scale: 1 }]
    : [{ translate: '0 0', opacity: 1 }, { translate: '0 9px', opacity: 0.72, offset: 0.3, easing: 'ease-in-out' }, { translate: '0 0', opacity: 1 }], { duration: 950, easing: SOFT });
}

export interface Float { n: number; kind: Kind | 'love' | 'up' | 'down' | 'new' }
const FLOATS = { like: ThumbsUp, dislike: ThumbsDown, love: Heart, up: TrendingUp, down: TrendingDown, new: Shuffle };

/** What other listeners do rises from the player and fades away. */
export function Floats({ items }: { items: Float[] }) {
  return (
    <div className="fm-floats" aria-hidden="true">
      {items.map(({ n, kind }) => {
        const Icon = FLOATS[kind];
        // Looks random, but stays the same whenever it is drawn again
        const dice = (k: number) => { const x = Math.sin(n * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
        return (
          <span key={n} style={{ '--x': `${dice(1) * 100}%`, '--sway': `${dice(2) * 70 - 35}px`, '--late': `${dice(3) * 0.35}s`, '--size': 0.8 + dice(4) * 0.6 } as CSSProperties}>
            <Icon size={26} fill={kind === 'like' || kind === 'dislike' || kind === 'love' ? 'currentColor' : 'none'} />
          </span>
        );
      })}
    </div>
  );
}

type Look = { name: string; icon: ReactNode; done: string };
const WAYS: Record<string, Look> = {
  next: { name: 'Pustit favorita hlasování', icon: <SkipForward size={22} />, done: 'Pouštíme favorita' },
  up: { name: 'Přidat energii', icon: <TrendingUp size={22} />, done: 'Přidáváme energii' },
  down: { name: 'Zklidnit', icon: <TrendingDown size={22} />, done: 'Zklidňujeme' },
  new: { name: 'Něco úplně jiného', icon: <Shuffle size={22} />, done: 'Měníme styl' },
  era: { name: 'Jinou dobu', icon: <CalendarRange size={22} />, done: '' },
  style: { name: 'Jiný žánr', icon: <Music size={22} />, done: '' },
  queue: { name: 'Další z fronty', icon: <ListMusic size={22} />, done: 'Pouštíme další z fronty' },
  stay: { name: 'Nechat hrát', icon: <Heart size={22} />, done: 'Písnička zůstává' }
};
const ERAS: Record<string, string> = { 1980: '80. léta', 1990: '90. léta', 2000: 'Nultá léta', 2010: '10. léta', 2020: 'Nové písničky' };
const STYLES: Record<string, [name: string, icon: ReactNode]> = {
  pop: ['Pop', <Music size={22} />],
  dance: ['Taneční', <Disc3 size={22} />],
  synth: ['Synth a italo', <AudioWaveform size={22} />],
  rock: ['Rock a indie', <Guitar size={22} />],
  rap: ['Rap a R&B', <MicVocal size={22} />],
  phonk: ['Phonk', <CarFront size={22} />],
  cz: ['České a slovenské', <MapPin size={22} />]
};
function lookOf(id: string): Look {
  const [about, what] = id.split(':');
  if (what && about === 'era') return { name: ERAS[what], icon: <strong>{what.slice(2)}</strong>, done: t('Přepínáme: {x}', { x: inside(t(ERAS[what])) }) };
  if (what && STYLES[what]) return { name: STYLES[what][0], icon: STYLES[what][1], done: t('Přepínáme: {x}', { x: inside(t(STYLES[what][0])) }) };
  return WAYS[id] || WAYS.new;
}
const QUESTIONS = { ask: 'Co s touhle písničkou?', era: 'Jakou dobu chceš?', style: 'Jaký žánr chceš?' };
const LEAVE = 420;

/** Enough people did not like the song: together they choose what happens with it. */
export function ChangePoll({ poll, song, voted, now, onChoose }: { poll?: Poll | null; song: string; voted?: string | null; now: () => number; onChoose: (id: string) => void }) {
  useLang();
  // Stays a moment longer, so it can leave gracefully
  const [last, setLast] = useState<Poll | null>(null);
  const keep = useRef<Poll | null>(null);
  if (poll) keep.current = poll;
  useEffect(() => {
    if (poll) { setLast(poll); return; }
    const timer = window.setTimeout(() => { keep.current = null; setLast(null); }, LEAVE);
    return () => window.clearTimeout(timer);
  }, [poll]);
  const p = poll || (last && keep.current);
  if (!p) return null;
  const total = Object.values(p.counts).reduce((a, b) => a + b, 0);
  const about = (o: Poll['options'][number]) => {
    if (o.track) return `${o.track.artist}, ${o.track.title}`;
    const now = o.id === 'era' ? ERAS[String(o.now)] : STYLES[String(o.now)]?.[0];
    return now ? t('Teď hraje: {x}', { x: inside(t(now)) }) : t('Vybereš v dalším kroku');
  };
  const queued = p.result === 'queue';
  const first = queued ? p.options[0]?.track : undefined;
  const rows: { id: Choice | 'stay'; mine: boolean; text: string }[] = [...p.options.map(o => ({ id: o.id, mine: o.id === 'next' && o.track?.id === voted, text: about(o) })), ...(queued ? [] : [{ id: 'stay' as const, mine: false, text: song }])];
  const step = p.about || 'ask';
  const left = Math.max(0, p.until - now());
  return (
    <section className={`fm-poll${poll ? '' : ' leaving'}`} data-result={p.result || undefined} aria-label={t('Změna písničky')}>
      <h2 key={p.result || step} role="status">{p.result ? t(lookOf(p.result).done) : t(QUESTIONS[step])}</h2>
      <div className="fm-poll-time"><span key={p.until} style={{ '--from': Math.min(1, left / p.length), animationDuration: `${left}ms` } as CSSProperties} /></div>
      <Glide key={`rows-${step}`}><ul>
        {rows.map(({ id, mine, text }) => {
          const { name, icon } = lookOf(id);
          const votes = p.counts[id] || 0;
          return (
            <li key={id} data-won={p.result === id || undefined}>
              <button type="button" className="fm-song" data-way={id} disabled={Boolean(p.result) || !poll} aria-pressed={p.mine === id} onClick={() => onChoose(id)} style={{ '--share': total ? votes / total : 0 } as CSSProperties}>
                <i aria-hidden="true">{icon}</i>
                <span><b>{first ? first.title : t(mine ? 'Pustit tvůj výběr' : name)}</b><span>{first ? first.artist : text}</span></span>
                {!queued && <em><Roll n={votes} /><Mark on={p.mine === id} /></em>}
              </button>
            </li>
          );
        })}
      </ul></Glide>
      {queued && <p className="fm-poll-why">{t('Písnička neměla úspěch. Skladby ve frontě mají přednost před hlasováním, proto teď hraje první z nich.')}</p>}
    </section>
  );
}
