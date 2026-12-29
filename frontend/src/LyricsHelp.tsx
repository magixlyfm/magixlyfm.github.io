import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, MutableRefObject, ReactNode } from 'react';
import { AudioLines, Captions, Heart, TextSearch, X } from 'lucide-react';
import { Roll, sparks } from './Crowd';
import type { LyricLine } from './types';
import { t, tn, useLang } from './i18n';

type Fault = 'timing' | 'wrong';
type Asked = { key: string; source: string; heard: boolean; until: number; length: number };
export type LyricsAnswer = { state: 'try' | 'none' | 'later' | 'used' | 'busy' | 'asking'; source?: string; heard?: boolean; lines?: LyricLine[] } & Partial<Asked>;
export type LyricsNews =
  | ({ kind: 'ask'; id: string } & Asked)
  | { kind: 'tally'; key: string; yes: number; no: number }
  | { kind: 'decided'; key: string; id: string; accepted: boolean };

const NAMES: Record<string, string> = { 'lrc.red': 'LRC.red', 'better-lyrics': 'BetterLyrics', netease: 'NetEase', kugou: 'KuGou', musixmatch: 'Musixmatch', lrclib: 'LRCLIB' };
const nameOf = (a: { source?: string; heard?: boolean }) => { const x = NAMES[a.source || ''] || t('jiného zdroje'); return a.heard ? t('{x}, srovnaný podle zpěvu', { x }) : x; };
const FIXED = 'magixly-fm-lyrics-fixed';
const countFixed = () => {
  let n = 1;
  try { n += Number(localStorage.getItem(FIXED)) || 0; localStorage.setItem(FIXED, String(n)); } catch { /* ignore */ }
  return tn('sedí {n} text|sedí {n} texty|sedí {n} textů', n);
};
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

type Step =
  | { at: 'closed' | 'ask' | 'working' }
  | { at: 'check'; name: string }
  | { at: 'waiting' | 'vote'; asked: Asked; name: string }
  | { at: 'thanks'; title: string; note: string }
  | { at: 'note'; note: string };
const STAYS: Partial<Record<Step['at'], number>> = { ask: 20000, check: 60000, thanks: 5500, note: 6500 };

/**
 * Lets listeners say that the lyrics are wrong. They try lyrics from other databases on their own page first,
 * and when some fit better, the others are asked whether they want them too.
 */
export function LyricsHelp({ songId, shown, now, news, onCall, onVote, onLook, onSound }: {
  songId: string;
  shown: boolean;
  now: () => number;
  news: MutableRefObject<((news: LyricsNews) => void) | null>;
  onCall: (event: 'try' | 'propose', what?: object) => Promise<LyricsAnswer>;
  onVote: (key: string, yes: boolean) => void;
  onLook: (what: LyricLine[] | string | null) => void;
  onSound: (kind: 'pick' | 'undo' | 'thanks' | 'near') => void;
}) {
  useLang();
  const [step, setStep] = useState<Step>({ at: 'closed' });
  const [tally, setTally] = useState<{ yes: number; no: number }>({ yes: 1, no: 0 });
  const [mine, setMine] = useState<boolean | null>(null);
  const [look, setLook] = useState<'old' | 'new'>('old');
  const latest = useRef(step);
  latest.current = step;
  const fault = useRef<Fault>('timing');
  const song = useRef(songId);
  song.current = songId;

  const open = shown && step.at !== 'closed';
  useEffect(() => { setStep({ at: 'closed' }); onLook(null); }, [songId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const stay = STAYS[step.at];
    if (!stay) return;
    const timer = window.setTimeout(() => close(true), stay);
    return () => window.clearTimeout(timer);
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps

  news.current = (e) => {
    const s = latest.current;
    if (e.kind === 'ask') {
      // Somebody who is just trying lyrics is not disturbed
      if (!shown || s.at === 'working' || s.at === 'check') return;
      setTally({ yes: 1, no: 0 });
      setMine(null);
      setLook('old');
      setStep({ at: 'vote', asked: e, name: nameOf(e) });
      onSound('near');
      return;
    }
    if ((s.at !== 'waiting' && s.at !== 'vote') || s.asked.key !== e.key) return;
    if (e.kind === 'tally') { setTally({ yes: e.yes, no: e.no }); return; }
    if (s.at === 'waiting') {
      if (e.accepted) thank(t('Text je opravený pro všechny'));
      else setStep({ at: 'note', note: t('Ostatní chtějí původní text. Nový zůstane jen tobě, než písnička skončí.') });
      return;
    }
    // The new lyrics come to everybody at once, the old ones have to be put back
    if (!e.accepted) onLook(null);
    if (e.accepted && mine) { onSound('thanks'); setStep({ at: 'thanks', title: t('Díky, platí nový text'), note: t('Rádio si ho pamatuje i pro příště.') }); }
    else setStep({ at: 'note', note: t(e.accepted ? 'Teď platí nový text.' : 'Zůstává původní text.') });
  };

  const thank = (title: string) => {
    onSound('thanks');
    setStep({ at: 'thanks', title, note: t('Díky tobě už {x}.', { x: countFixed() }) });
  };
  const close = (quiet = false) => {
    if (!quiet) onSound('undo');
    // Left without an answer: back to what everybody sees
    if (latest.current.at === 'check' || latest.current.at === 'vote') onLook(null);
    setStep({ at: 'closed' });
  };
  const attempt = async (what: Fault) => {
    fault.current = what;
    const from = song.current;
    onSound('pick');
    setStep({ at: 'working' });
    // Even a quick answer stays long enough to be seen
    const [answer] = await Promise.all([onCall('try', { kind: what }), new Promise(r => window.setTimeout(r, 1000))]);
    if (song.current !== from) return;
    if (answer.state === 'try' && answer.lines) { onLook(answer.lines); setStep({ at: 'check', name: nameOf(answer) }); return; }
    onLook(null);
    setStep({ at: 'note', note: t(answer.state === 'none' ? 'Nic dalšího jsme nenašli. Zůstává původní text.' : 'Teď to nejde zkusit. Dej tomu chvilku.') });
  };
  const propose = async () => {
    const from = song.current;
    const answer = await onCall('propose');
    if (song.current !== from) return;
    if (answer.state === 'used') thank(t('Díky, text je opravený'));
    else if (answer.state === 'asking' && answer.key) { onSound('pick'); setTally({ yes: 1, no: 0 }); setStep({ at: 'waiting', asked: answer as Asked, name: nameOf(answer) }); }
    else setStep({ at: 'note', note: t(answer.state === 'busy' ? 'Právě se hlasuje o jiném textu. Zkus to za chvilku.' : 'Teď to nejde uložit. Nový text zůstane jen tobě.') });
  };
  const compare = (asked: Asked, to: 'old' | 'new') => { if (to === look) return; onSound('pick'); setLook(to); onLook(to === 'new' ? asked.key : null); };
  const vote = (asked: Asked, yes: boolean) => { onSound('pick'); setMine(yes); onVote(asked.key, yes); compare(asked, yes ? 'new' : 'old'); };

  // The card grows and shrinks to what it says
  const card = useRef<HTMLDivElement>(null);
  const height = useRef<number>(0);
  useLayoutEffect(() => {
    const el = card.current;
    const before = height.current;
    height.current = open && el ? el.offsetHeight : 0;
    if (!el || !before || !height.current || before === height.current || calm()) return;
    el.animate([{ height: `${before}px` }, { height: `${height.current}px` }], { duration: 520, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
  }, [step, open]);
  const burst = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const host = burst.current;
    if (step.at !== 'thanks' || !host || calm()) return;
    const timer = window.setTimeout(() => sparks(host, { n: 18, from: 14, to: 58, spread: [-10, 190], fall: 24 }), 240);
    return () => window.clearTimeout(timer);
  }, [step.at]);

  // What it said last stays in it while it leaves
  const last = useRef<ReactNode>(null);
  const time = (a: Asked) => { const left = Math.max(0, a.until - now()); return <div className="fm-poll-time"><span key={a.key} style={{ '--from': Math.min(1, left / a.length), animationDuration: `${left}ms` } as CSSProperties} /></div>; };
  const clock = useRef<{ key: string; bar: ReactNode }>({ key: '', bar: null });
  if ((step.at === 'waiting' || step.at === 'vote') && clock.current.key !== step.asked.key) clock.current = { key: step.asked.key, bar: time(step.asked) };
  const head = (title: string) => <div className="fm-help-head"><b>{title}</b><button type="button" className="fm-help-x" onClick={() => close()} aria-label={t('Zavřít')}><X size={18} /></button></div>;
  const body = (): ReactNode => {
    switch (step.at) {
      case 'ask': return <>
        {head(t('Co je s textem?'))}
        <button type="button" className="fm-help-row" onClick={() => void attempt('timing')}><i><AudioLines size={20} aria-hidden /></i>{t('Nesedí do hudby')}</button>
        <button type="button" className="fm-help-row" onClick={() => void attempt('wrong')}><i><TextSearch size={20} aria-hidden /></i>{t('Má špatná slova')}</button>
      </>;
      case 'working': return <p className="fm-help-work"><span aria-hidden="true"><i /><i /><i /><i /></span>{t('Hledáme jiný text')}</p>;
      case 'check': return <>
        {head(t('Sedí tenhle líp?'))}
        <p>{t('Text z {x}. Zatím ho vidíš jen ty.', { x: step.name })}</p>
        <div className="fm-help-two">
          <button type="button" className="yes" onClick={() => void propose()}>{t('Ano, sedí')}</button>
          <button type="button" onClick={() => void attempt(fault.current)}>{t('Zkusit další')}</button>
        </div>
      </>;
      case 'waiting': return <>
        <b>{t('Ptáme se ostatních')}</b>
        {clock.current.bar}
        <p className="fm-help-tally"><span><Roll n={tally.yes} /> {t('pro nový')}</span><span>{tally.no ? <Roll n={tally.no} /> : 0} {t('pro původní')}</span></p>
      </>;
      case 'vote': return <>
        <b>{t('Je nový text lepší?')}</b>
        {clock.current.bar}
        <p>{t('Někdo našel text z {x}. Přepni si je a porovnej.', { x: step.name })}</p>
        <div className="fm-help-switch" data-look={look} role="group" aria-label={t('Který text je vidět')}>
          <button type="button" aria-pressed={look === 'old'} onClick={() => compare(step.asked, 'old')}>{t('Původní')}</button>
          <button type="button" aria-pressed={look === 'new'} onClick={() => compare(step.asked, 'new')}>{t('Nový')}</button>
        </div>
        <div className="fm-help-two">
          <button type="button" className={mine === true ? 'yes' : ''} aria-pressed={mine === true} onClick={() => vote(step.asked, true)}>{t('Chci nový')}</button>
          <button type="button" className={mine === false ? 'yes' : ''} aria-pressed={mine === false} onClick={() => vote(step.asked, false)}>{t('Nechat původní')}</button>
        </div>
      </>;
      case 'thanks': return <div className="fm-help-thanks">
        <span ref={burst} className="fm-sparks" aria-hidden="true" />
        <i><Heart size={22} fill="currentColor" aria-hidden /></i>
        <span><b>{step.title}</b><span>{step.note}</span></span>
      </div>;
      case 'note': return <p>{step.note}</p>;
      default: return null;
    }
  };
  if (step.at !== 'closed') last.current = <div key={step.at} className="fm-help-in">{body()}</div>;

  return (
    <div className="fm-help" data-shown={shown} onKeyDown={e => { if (e.key === 'Escape' && open) close(); }}>
      <button type="button" className="fm-headbtn" tabIndex={shown ? 0 : -1} aria-expanded={open} onClick={() => { if (step.at === 'closed') { onSound('pick'); setStep({ at: 'ask' }); } else if (step.at === 'ask') close(); }}><Captions size={18} aria-hidden />{t('Nesedí text?')}</button>
      <div ref={card} className="fm-help-card" data-open={open} role="status" inert={!open}>{last.current}</div>
    </div>
  );
}
