import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AudioLines, Captions, Heart, TextSearch, X } from 'lucide-react';
import { sparks } from './Crowd';

export type LyricsFault = 'timing' | 'wrong';
export interface LyricsAnswer { state: 'changed' | 'none' | 'noted' | 'later'; source?: string; heard?: boolean; more?: number }

const NAMES: Record<string, string> = { 'lrc.red': 'LRC.red', 'better-lyrics': 'BetterLyrics', netease: 'NetEase', kugou: 'KuGou', musixmatch: 'Musixmatch', lrclib: 'LRCLIB' };
const FIXED = 'magixly-fm-lyrics-fixed';
const fixedSoFar = () => { try { return Number(localStorage.getItem(FIXED)) || 0; } catch { return 0; } };
const texts = (n: number) => (n === 1 ? 'sedí 1 text' : n < 5 ? `sedí ${n} texty` : `sedí ${n} textů`);

type Step = { at: 'idle' | 'ask' | 'working' | 'check' | 'thanks' | 'note'; source?: string; note?: string; fixed?: number };

/** Lets listeners say that the lyrics are wrong. The radio then tries the next database, for everybody. */
export function LyricsHelp({ songId, shown, onReport, onSound }: {
  songId: string;
  shown: boolean;
  onReport: (fault: LyricsFault) => Promise<LyricsAnswer>;
  onSound: (kind: 'pick' | 'undo' | 'thanks') => void;
}) {
  const [step, setStep] = useState<Step>({ at: 'idle' });
  const fault = useRef<LyricsFault>('timing');
  const song = useRef(songId);
  song.current = songId;
  useEffect(() => { setStep({ at: 'idle' }); }, [songId]);
  useEffect(() => {
    const stay = { idle: 0, ask: 15000, working: 0, check: 40000, thanks: 5200, note: 6000 }[step.at];
    if (!stay) return;
    const timer = window.setTimeout(() => setStep({ at: 'idle' }), stay);
    return () => window.clearTimeout(timer);
  }, [step]);

  // The card grows and shrinks to what it says
  const card = useRef<HTMLDivElement>(null);
  const size = useRef<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const el = card.current;
    if (!el) return;
    const now = { w: el.offsetWidth, h: el.offsetHeight };
    const before = size.current;
    size.current = now;
    if (!before || (before.w === now.w && before.h === now.h) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    el.animate([{ width: `${before.w}px`, height: `${before.h}px` }, { width: `${now.w}px`, height: `${now.h}px` }], { duration: 520, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
  }, [step, shown]);

  const burst = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (step.at !== 'thanks' || !burst.current || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const host = burst.current;
    const timer = window.setTimeout(() => sparks(host, { n: 18, from: 14, to: 58, spread: [-190, 10], fall: 24 }), 240);
    return () => window.clearTimeout(timer);
  }, [step.at]);

  const report = async (what: LyricsFault) => {
    fault.current = what;
    const from = song.current;
    onSound('pick');
    setStep({ at: 'working' });
    // Even a quick answer stays long enough to be seen
    const [answer] = await Promise.all([onReport(what), new Promise(r => window.setTimeout(r, 1100))]);
    if (song.current !== from) return;
    if (answer.state === 'changed') setStep({ at: 'check', source: `${NAMES[answer.source || ''] || 'jiného zdroje'}${answer.heard ? ', srovnaný podle zpěvu' : ''}` });
    else setStep({
      at: 'note',
      note: answer.state === 'none' ? 'Další zdroje nic lepšího nemají. Zůstává text, který seděl nejlíp.'
        : answer.state === 'noted' ? `Díky, máme to. Až to potvrdí ještě ${answer.more === 1 ? 'jeden člověk' : `${answer.more} lidi`}, zkusíme jiný zdroj.`
          : 'Teď to nejde zkusit. Dej tomu chvilku.'
    });
  };
  const good = () => {
    const fixed = fixedSoFar() + 1;
    try { localStorage.setItem(FIXED, String(fixed)); } catch { /* ignore */ }
    onSound('thanks');
    setStep({ at: 'thanks', fixed });
  };
  const close = () => { onSound('undo'); setStep({ at: 'idle' }); };

  return (
    <div ref={card} className="fm-help" data-at={step.at} data-shown={shown} aria-hidden={!shown}>
      <div key={step.at} className="fm-help-in" role="status">
        {step.at === 'idle' && (
          <button type="button" className="fm-help-open" tabIndex={shown ? 0 : -1} onClick={() => { onSound('pick'); setStep({ at: 'ask' }); }}><Captions size={18} aria-hidden />Nesedí text?</button>
        )}
        {step.at === 'ask' && <>
          <header><b>Co je s textem?</b><button type="button" className="fm-help-x" onClick={close} aria-label="Zavřít"><X size={18} /></button></header>
          <button type="button" className="fm-help-row" onClick={() => void report('timing')}><i><AudioLines size={20} aria-hidden /></i>Nesedí do hudby</button>
          <button type="button" className="fm-help-row" onClick={() => void report('wrong')}><i><TextSearch size={20} aria-hidden /></i>Má špatná slova</button>
        </>}
        {step.at === 'working' && <p className="fm-help-work"><span aria-hidden="true"><i /><i /><i /><i /></span>Zkoušíme jiný zdroj</p>}
        {step.at === 'check' && <>
          <b>Teď je tu text z {step.source}</b>
          <p>Sedí líp?</p>
          <div className="fm-help-two">
            <button type="button" className="yes" onClick={good}>Ano, sedí</button>
            <button type="button" onClick={() => void report(fault.current)}>Ještě ne</button>
          </div>
        </>}
        {step.at === 'thanks' && (
          <div className="fm-help-thanks">
            <span ref={burst} className="fm-sparks" aria-hidden="true" />
            <i><Heart size={22} fill="currentColor" aria-hidden /></i>
            <span><b>Díky, je opravený pro všechny</b><span>Díky tobě už {texts(step.fixed || 1)}.</span></span>
          </div>
        )}
        {step.at === 'note' && <p>{step.note}</p>}
      </div>
    </div>
  );
}
