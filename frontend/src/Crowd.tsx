import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { Check, Heart, Shuffle, ThumbsDown, ThumbsUp, TrendingDown, TrendingUp } from 'lucide-react';
import type { Poll, Reactions as Counts } from './types';

type Kind = 'like' | 'dislike';

const RAYS = Array.from({ length: 10 }, (_, i) => i);

/** Thumbs up and down for the song on air. They slide out of the play button once the radio is on. */
export function Reactions({ counts, shown, onReact }: { counts?: Counts; shown: boolean; onReact: (kind: Kind) => void }) {
  const [burst, setBurst] = useState<{ kind: Kind; n: number }>({ kind: 'like', n: 0 });
  const press = (kind: Kind) => {
    if (counts?.mine !== kind) setBurst(b => ({ kind, n: b.n + 1 }));
    onReact(kind);
  };
  const button = (kind: Kind, n: number, label: string) => {
    const mine = counts?.mine === kind;
    const Icon = kind === 'like' ? ThumbsUp : ThumbsDown;
    const fresh = burst.kind === kind && burst.n > 0;
    return (
      <button type="button" className="fm-react" data-kind={kind} aria-pressed={mine} aria-label={`${label}${n ? `, celkem ${n}` : ''}`} title={label} tabIndex={shown ? 0 : -1} onClick={() => press(kind)}>
        <i key={`i${fresh ? burst.n : 0}`} className={fresh ? 'fresh' : undefined}><Icon size={21} fill={mine ? 'currentColor' : 'none'} aria-hidden /></i>
        {fresh && kind === 'like' && (
          <span className="fm-rays" key={`r${burst.n}`} aria-hidden="true">{RAYS.map(i => <span key={i} style={{ '--turn': `${i * 36}deg`, '--far': i % 2 ? 1 : 0.7 } as CSSProperties} />)}</span>
        )}
        {n > 0 && <b key={`b${n}`}>{n}</b>}
      </button>
    );
  };
  return (
    <div className="fm-reactions" data-shown={shown} aria-hidden={!shown} role="group" aria-label="Jak se ti písnička líbí">
      {button('like', counts?.likes ?? 0, 'Líbí se mi')}
      {button('dislike', counts?.dislikes ?? 0, 'Nelíbí se mi')}
    </div>
  );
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
        const dice = (k: number) => ((n * 7919 + k * 104729) % 997) / 997;
        return (
          <span key={n} style={{ '--x': `${dice(1) * 100}%`, '--sway': `${dice(2) * 70 - 35}px`, '--late': `${dice(3) * 0.35}s`, '--size': 0.8 + dice(4) * 0.6 } as CSSProperties}>
            <Icon size={26} fill={kind === 'like' || kind === 'dislike' || kind === 'love' ? 'currentColor' : 'none'} />
          </span>
        );
      })}
    </div>
  );
}

const WAYS = {
  up: { name: 'Přidat energii', Icon: TrendingUp, done: 'Přidáváme energii' },
  down: { name: 'Zklidnit', Icon: TrendingDown, done: 'Zklidňujeme' },
  new: { name: 'Něco úplně jiného', Icon: Shuffle, done: 'Měníme styl' },
  stay: { name: 'Nechat hrát', Icon: Heart, done: 'Písnička zůstává' }
};
const LEAVE = 420;

/** Enough people did not like the song: together they choose what happens with it. */
export function ChangePoll({ poll, song, now, onChoose }: { poll?: Poll | null; song: string; now: () => number; onChoose: (id: string) => void }) {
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
  const rows = [...p.options.map(o => ({ id: o.id, text: `${o.track.artist}, ${o.track.title}` })), { id: 'stay' as const, text: song }];
  const left = Math.max(0, p.until - now());
  return (
    <section className={`fm-poll${poll ? '' : ' leaving'}`} data-result={p.result || undefined} aria-label="Změna písničky">
      <h2 key={p.result || 'ask'} role="status">{p.result ? WAYS[p.result].done : 'Co s touhle písničkou?'}</h2>
      <div className="fm-poll-time"><span key={p.until} style={{ '--from': Math.min(1, left / p.length), animationDuration: `${left}ms` } as CSSProperties} /></div>
      <ul>
        {rows.map(({ id, text }) => {
          const { name, Icon } = WAYS[id];
          const votes = p.counts[id] || 0;
          return (
            <li key={id} data-won={p.result === id || undefined}>
              <button type="button" className="fm-song" data-way={id} disabled={Boolean(p.result) || !poll} aria-pressed={p.mine === id} onClick={() => onChoose(id)} style={{ '--share': total ? votes / total : 0 } as CSSProperties}>
                <i><Icon size={22} aria-hidden /></i>
                <span><b>{name}</b><span>{text}</span></span>
                <em>{p.mine === id && <Check size={16} strokeWidth={3} aria-label="Tvůj hlas" />}{votes > 0 && <b key={votes}>{votes}</b>}</em>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
