import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, FormEvent, KeyboardEvent, PointerEvent, ReactNode, RefObject } from 'react';
import { ChevronDown, GripVertical, ListPlus, ListStart, LogOut, Mic2, MoreHorizontal, Music2, Play, Radio, RotateCcw, Search, SkipForward, Star, ThumbsDown, ThumbsUp, Trash2, TriangleAlert, Undo2, X } from 'lucide-react';
import { getInitialBackendUrl, getOwnBackendUrl } from './serverUrl';
import { useCoverTint } from './coverColor';
import { Swap } from './motion';
import { getLang, t as tr, tn, useLang } from './i18n';
import './admin.css';

type List = 'favorite' | 'normal';
type Filter = 'all' | List | 'removed';
type Source = 'music' | 'youtube';
type Sort = 'fits' | 'added' | 'name' | 'played' | 'year';

/** What every song has, wherever it is shown. Without `list` it is not saved in the radio. */
interface Tune {
  key: string;
  title: string;
  artist: string;
  coverUrl?: string;
  list?: List;
  id?: string;
  duration?: number;
  music?: boolean;
}
interface Song extends Tune { list: List; year?: number; trending?: boolean; added?: number; played?: number; taste?: 'liked' | 'disliked'; known?: string; style?: string; energy?: number }
interface Found extends Tune { id: string; duration: number; album?: string; otherVersion?: string; played?: number }
interface Queued extends Tune { uid: number; state: 'loading' | 'ready' | 'failed'; error?: string; now?: boolean; other?: boolean; duration: number }

interface Air {
  serverNow: number;
  startedAt: number;
  duration: number;
  round: number;
  listeners: number;
  mood: string;
  likes?: number;
  dislikes?: number;
  current: (Tune & { id: string; duration: number }) | null;
  changingTo?: string;
  queue: Queued[];
  vote: (Tune & { id: string; votes: number; leads: boolean })[];
  recent: (Tune & { id: string; at: number })[];
}
interface Notice { text: string; kind?: 'bad' | 'warn'; undo?: () => void }

const PAGE = 60;
const SOURCES: [Source, string][] = [['music', 'YT Music'], ['youtube', 'YouTube']];
const SORTS: [Sort, string][] = [['fits', 'Co se teď hodí'], ['added', 'Naposledy přidané'], ['name', 'Podle interpreta'], ['played', 'Naposledy hrané'], ['year', 'Od nejnovějších']];
/** What the list can be narrowed down by. */
const FACETS: { id: string; all: string; of: (s: Song) => string | undefined; options: [string, string][] }[] = [
  { id: 'known', all: 'Známé i neznámé', of: s => s.known, options: [['hit', 'Velké hity'], ['known', 'Známé'], ['gem', 'Méně známé']] },
  { id: 'era', all: 'Všechny roky', of: s => (s.year ? String(s.year < 1980 ? 1970 : Math.min(2020, Math.floor(s.year / 10) * 10)) : undefined), options: [['2020', '2020 a novější'], ['2010', '2010 až 2019'], ['2000', '2000 až 2009'], ['1990', '90. léta'], ['1980', '80. léta'], ['1970', 'Starší než 1980']] },
  { id: 'style', all: 'Všechny žánry', of: s => s.style, options: [['pop', 'Pop'], ['dance', 'Taneční'], ['synth', 'Synth a italo'], ['rock', 'Rock a indie'], ['rap', 'Rap a R&B'], ['phonk', 'Phonk'], ['cz', 'České a slovenské']] },
  { id: 'energy', all: 'Klidné i živé', of: s => (s.energy === undefined ? undefined : s.energy < 47 ? 'low' : s.energy < 58 ? 'mid' : 'high'), options: [['low', 'Klidné'], ['mid', 'Tak akorát'], ['high', 'Energické']] }
];
const SOURCE = 'magixly-fm-admin-source';
const readSource = (): Source => { try { return localStorage.getItem(SOURCE) === 'youtube' ? 'youtube' : 'music'; } catch { return 'music'; } };
const server = getInitialBackendUrl();
// Anyone can send a link with their own ?server=. The sign-in belongs to one server and is never sent to another.
const foreign = server !== getOwnBackendUrl();
const TOKEN = `magixly-fm-admin@${server}`;
try {
  const old = localStorage.getItem('magixly-fm-admin');
  if (old) {
    localStorage.setItem(`magixly-fm-admin@${getOwnBackendUrl()}`, old);
    localStorage.removeItem('magixly-fm-admin');
  }
} catch { /* ignore */ }

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const count = (n: number) => n.toLocaleString(getLang());
const readToken = () => { try { return localStorage.getItem(TOKEN) || ''; } catch { return ''; } };
const small = (url?: string) => url?.replace(/\/\d+x\d+-/, '/120x120-').replace(/=w\d+-h\d+/, '=w120-h120');

class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

async function api<T>(path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${server}/api/admin/${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'x-admin-token': readToken(), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  } catch { throw new ApiError(tr('Rádio neodpovídá. Zkontroluj, že běží.'), 0); }
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new ApiError((data?.error && tr(data.error)) || tr('Server téhle stránce nerozumí. Restartuj rádio.'), res.status);
  return data as T;
}

const minutes = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const large = (url?: string) => url?.replace(/\/\d+x\d+-/, '/1000x1000-').replace(/=w\d+-h\d+/, '=w800-h800');
const clock = (t: number) => new Date(t).toLocaleTimeString(getLang(), { hour: 'numeric', minute: '2-digit' });
const songs = (n: number) => tn('{n} písnička|{n} písničky|{n} písniček', n, count(n));
const people = (n: number) => tn('{n} posluchač|{n} posluchači|{n} posluchačů', n, count(n));
const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return tr('před chvilkou');
  if (m < 60) return tr('před {n} min', { n: m });
  if (m < 24 * 60) return tr('před {n} h', { n: Math.round(m / 60) });
  const d = Math.round(m / 1440);
  return d === 1 ? tr('včera') : tr('před {n} dny', { n: d });
};
/** The server counts the time itself: "Pozor, hrála před 5 min." */
const warned = (text: string) => {
  const when = /^Pozor, hrála (?:před (\d+) (min|h)|před chvilkou)\.$/.exec(text);
  return when ? tr('Pozor, hrála {x}.', { x: when[1] ? tr(when[2] === 'h' ? 'před {n} h' : 'před {n} min', { n: when[1] }) : tr('před chvilkou') }) : tr(text);
};
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const EASE = 'cubic-bezier(0.16, 1, 0.3, 1)';

function Cover({ url }: { url?: string }) {
  return url ? <img src={small(url)} alt="" referrerPolicy="no-referrer" loading="lazy" width={48} height={48} draggable={false} /> : <span className="ad-nocover"><Music2 size={18} aria-hidden /></span>;
}

function Name({ song, children }: { song: Tune; children?: ReactNode }) {
  return <span className="ad-name"><b title={song.title}>{song.title}</b><span>{children ?? song.artist}</span></span>;
}

/** Rows glide to their new places when the order changes, and new ones grow in. */
function useGlide(box: RefObject<HTMLElement | null>, order: string) {
  const places = useRef<Map<string, number> | null>(null);
  useLayoutEffect(() => {
    const now = new Map<string, number>();
    for (const el of box.current?.querySelectorAll<HTMLElement>('[data-glide]') || []) {
      const id = el.dataset.glide!;
      now.set(id, el.offsetTop);
      if (!places.current || calm()) continue;
      const before = places.current.get(id);
      if (before === undefined) el.animate([{ opacity: 0, transform: 'translateX(-28px)' }, { opacity: 1, transform: 'none' }], { duration: 520, easing: EASE });
      else if (before !== el.offsetTop) el.animate([{ transform: `translateY(${before - el.offsetTop}px)` }, { transform: 'none' }], { duration: 480, easing: EASE });
    }
    places.current = now;
  }, [box, order]);
}

/** The cover flies from the list to the queue, so it is clear where the song went. */
function fly(from: Element | null | undefined) {
  const img = from?.closest('li')?.querySelector('img, .ad-nocover');
  const target = [...document.querySelectorAll('[data-landing]')].find(el => el.getClientRects().length > 0);
  if (!img || !target || calm()) return;
  const a = img.getBoundingClientRect();
  const b = target.getBoundingClientRect();
  const y = Math.min(b.top, innerHeight - 60);
  const ghost = img.cloneNode(true) as HTMLElement;
  ghost.className = 'ad-ghost';
  Object.assign(ghost.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px` });
  document.querySelector('.ad')!.append(ghost);
  const dx = b.left - a.left, dy = y - a.top;
  ghost.animate([
    { transform: 'none', opacity: 1 },
    { transform: `translate(${dx * 0.45}px, ${dy * 0.45 - 70}px) scale(1.35) rotate(-6deg)`, opacity: 1, offset: 0.45 },
    { transform: `translate(${dx}px, ${dy}px) scale(0.7)`, opacity: 0.2 }
  ], { duration: 720, easing: 'cubic-bezier(0.45, 0.05, 0.25, 1)' }).onfinish = () => {
    ghost.remove();
    target.animate([{ transform: 'none' }, { transform: 'scale(1.08)' }, { transform: 'none' }], { duration: 380, easing: 'ease-out' });
  };
}

/** The queue: drag a song by its handle, or move it with the arrow keys. */
function QueueList({ items, starts, act }: { items: Queued[]; starts: number[]; act: (path: string, body: object, undo?: string) => void }) {
  const box = useRef<HTMLUListElement>(null);
  const [drag, setDrag] = useState<{ uid: number; from: number; to: number; by: number; start: number; row: number } | null>(null);
  // Shown in the new order at once; the radio confirms it a moment later
  const [asked, setAsked] = useState<{ order: number[]; of: Queued[] } | null>(null);
  const shown = useMemo(() => {
    if (!asked || asked.of !== items) return items;
    return asked.order.map(uid => items.find(i => i.uid === uid)!).filter(Boolean);
  }, [items, asked]);
  useGlide(box, drag ? 'drag' : shown.map(i => i.uid).join());

  const place = (uid: number, to: number) => {
    const from = shown.findIndex(i => i.uid === uid);
    if (to < 0 || to >= shown.length || to === from) return;
    const order = shown.map(i => i.uid).filter(u => u !== uid);
    order.splice(to, 0, uid);
    setAsked({ order, of: items });
    act('queue/move', { uid, to });
  };
  const grab = (e: PointerEvent<HTMLButtonElement>, uid: number, from: number) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ uid, from, to: from, by: 0, start: e.clientY, row: e.currentTarget.closest('li')!.offsetHeight });
  };
  const pull = (e: PointerEvent) => setDrag(d => {
    if (!d) return d;
    const by = Math.max(-d.from * d.row, Math.min((shown.length - 1 - d.from) * d.row, e.clientY - d.start));
    return { ...d, by, to: d.from + Math.round(by / d.row) };
  });
  const drop = () => { if (drag) { setDrag(null); place(drag.uid, drag.to); } };
  const keys = (e: KeyboardEvent, uid: number, at: number) => {
    const step = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
    if (step) { e.preventDefault(); place(uid, at + step); }
  };
  const shift = (i: number) => {
    if (!drag || i === drag.from) return 0;
    if (i > drag.from && i <= drag.to) return -drag.row;
    if (i < drag.from && i >= drag.to) return drag.row;
    return 0;
  };

  return (
    <ul ref={box} className="ad-queue" data-dragging={Boolean(drag)}>
      {shown.map((s, i) => {
        const held = drag?.uid === s.uid;
        return (
          <li key={s.uid} data-glide={s.uid} data-held={held} data-state={s.state} style={drag ? { transform: `translateY(${held ? drag.by : shift(i)}px)` } : undefined}>
            <button type="button" className="ad-grip" onPointerDown={e => grab(e, s.uid, i)} onPointerMove={pull} onPointerUp={drop} onPointerCancel={() => setDrag(null)} onKeyDown={e => keys(e, s.uid, i)} aria-label={tr('Přesunout {x}, šipkami nahoru a dolů', { x: s.title })} title={tr('Přetáhni jinam')}><GripVertical size={18} /></button>
            <Cover url={s.coverUrl} />
            <Name song={s}>
              {s.state === 'failed' ? <em>{tr(s.error || '')}</em> : s.now ? tr('Pustí se, jakmile se stáhne') : s.state === 'loading' ? tr('Stahuje se') : <>{s.artist}, {tr('asi v {x}', { x: clock(starts[i]) })}{s.other ? `, ${tr('jiná nahrávka')}` : ''}</>}
            </Name>
            {s.state === 'failed'
              ? <button type="button" className="ad-icon" onClick={() => act('queue/retry', { uid: s.uid })} aria-label={tr('Zkusit znovu stáhnout {x}', { x: s.title })} title={tr('Zkusit znovu')}><RotateCcw size={17} /></button>
              : <button type="button" className="ad-icon" disabled={s.now} onClick={() => act('queue/play', { uid: s.uid })} aria-label={tr('Pustit {x} hned všem', { x: s.title })} title={tr('Pustit hned všem')}><Play size={17} fill="currentColor" /></button>}
            <button type="button" className="ad-icon" onClick={() => act('queue/remove', { uid: s.uid }, tr('{x} je z fronty pryč.', { x: s.title }))} aria-label={tr('Vyhodit {x} z fronty', { x: s.title })} title={tr('Vyhodit z fronty')}><X size={18} /></button>
            {s.state === 'loading' && <span className="ad-loading" aria-hidden />}
          </li>
        );
      })}
    </ul>
  );
}

/** How far the song is. Moves by itself, so nothing has to be drawn again and again. */
function Progress({ air, offset }: { air: Air; offset: number }) {
  const [, tick] = useState(0);
  const bar = useRef<HTMLSpanElement>(null);
  useEffect(() => { const t = setInterval(() => tick(n => n + 1), 1000); return () => clearInterval(t); }, []);
  const at = Math.max(0, Math.min(air.duration, (Date.now() + offset - air.startedAt) / 1000));
  useEffect(() => {
    const now = Math.max(0, Math.min(air.duration, (Date.now() + offset - air.startedAt) / 1000));
    const run = bar.current?.animate([{ transform: `scaleX(${now / air.duration})` }, { transform: 'scaleX(1)' }], { duration: Math.max(1, (air.duration - now) * 1000), fill: 'forwards' });
    return () => run?.cancel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [air.startedAt, air.duration]);
  return (
    <div className="ad-progress">
      <span className="ad-track"><span ref={bar} /></span>
      <span>{minutes(at)}</span><span>{minutes(air.duration)}</span>
    </div>
  );
}

function Login({ onDone }: { onDone: () => void }) {
  const [status, setStatus] = useState<{ ready: boolean; canChoose: boolean } | null>(null);
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [trusted, setTrusted] = useState(!foreign);

  useEffect(() => { api<{ ready: boolean; canChoose: boolean }>('status').then(setStatus, e => setError(e.message)); }, []);

  const choosing = status !== null && !status.ready;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (choosing && password !== again) { setError(tr('Hesla se neshodují.')); return; }
    setBusy(true);
    setError('');
    try {
      const { token } = await api<{ token: string }>(choosing ? 'password' : 'login', { password });
      localStorage.setItem(TOKEN, token);
      onDone();
    } catch (err) { setError((err as Error).message); }
    setBusy(false);
  };

  if (!trusted) {
    return (
      <div className="ad-login">
        <h1>{tr('Je to tvoje rádio?')}</h1>
        <p>{tr('Tenhle odkaz vede na server {x}. Heslo zadej, jen když tu adresu znáš.', { x: server })}</p>
        <button type="button" className="ad-main" onClick={() => setTrusted(true)}>Ano, je to moje</button>
        <a href="#">{tr('Zpátky do rádia')}</a>
      </div>
    );
  }

  return (
    <form className="ad-login" onSubmit={submit}>
      <h1>{choosing ? tr('Zvol si heslo') : tr('Správa rádia')}</h1>
      {choosing && !status.canChoose ? (
        <p>{tr('Heslo ještě není zvolené. Otevři tuhle stránku na počítači, kde běží rádio.')}</p>
      ) : status && (
        <>
          {choosing && <p>{tr('Budeš se jím přihlašovat do správy. Aspoň 8 znaků.')}</p>}
          <label htmlFor="ad-password">{tr('Heslo')}</label>
          <input id="ad-password" type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete={choosing ? 'new-password' : 'current-password'} minLength={choosing ? 8 : undefined} required autoFocus />
          {choosing && (
            <>
              <label htmlFor="ad-again">{tr('Heslo ještě jednou')}</label>
              <input id="ad-again" type="password" value={again} onChange={e => setAgain(e.target.value)} autoComplete="new-password" required />
            </>
          )}
          <button type="submit" className="ad-main" disabled={busy}>{choosing ? tr('Uložit heslo') : tr('Přihlásit se')}</button>
        </>
      )}
      {error && <p className="ad-error" role="alert">{error}</p>}
      <a href="#">{tr('Zpátky do rádia')}</a>
    </form>
  );
}

function Studio({ onSignedOut }: { onSignedOut: () => void }) {
  const [library, setLibrary] = useState<Song[] | null>(null);
  const [removed, setRemoved] = useState<Song[]>([]);
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<Sort>('fits');
  const [narrow, setNarrow] = useState<Record<string, string>>({});
  const [fits, setFits] = useState<{ on?: string; fits: Record<string, number> }>({ fits: {} }); // 0-100: how well a song would follow now
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [found, setFound] = useState<Found[] | null>(null);
  const [source, setSource] = useState<Source>(readSource);
  const [searching, setSearching] = useState(false);
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState('');
  const [notice, setNotice] = useState<(Notice & { n: number }) | null>(null);
  const [air, setAir] = useState<Air | null>(null);
  const [tab, setTab] = useState<'songs' | 'air'>('songs');
  const searchBox = useRef<HTMLInputElement>(null);
  const noticeCount = useRef(0);
  const airAsked = useRef(0);

  const say = useCallback((n: Notice | null) => setNotice(n && { ...n, n: ++noticeCount.current }), []);
  const failed = useCallback((err: unknown) => {
    const e = err as ApiError;
    if (e.status === 401) onSignedOut();
    else say({ text: e.message, kind: 'bad' });
  }, [onSignedOut, say]);

  useEffect(() => {
    api<{ songs: Song[]; removed: Song[] }>('songs').then(d => { setLibrary(d.songs); setRemoved(d.removed); }, failed);
  }, [failed]);

  // An answer that set out before the last change would bring the old state back for a moment
  const showAir = useCallback((next: Air) => { airAsked.current++; setAir(next); }, []);
  const failing = useRef(false);
  const reloadAir = useCallback(async () => {
    const mine = ++airAsked.current;
    try {
      const next = await api<Air>('air');
      failing.current = false;
      if (mine === airAsked.current) setAir(next);
    } catch (e) {
      if ((e as ApiError).status === 401 || !failing.current) failed(e);
      failing.current = true;
    }
  }, [failed]);
  useEffect(() => {
    void reloadAir();
    const timer = setInterval(() => { if (!document.hidden) void reloadAir(); }, 2000);
    return () => clearInterval(timer);
  }, [reloadAir]);

  // With every new song (or another end of the queue) other songs fit
  const last = [...(air?.queue || [])].reverse().find(s => s.state !== 'failed');
  const follows = air ? `${air.round}|${last?.uid ?? ''}` : '';
  useEffect(() => {
    if (!follows) return;
    let mine = true;
    api<{ on?: string; fits: Record<string, number> }>('fits').then(d => { if (mine) setFits(d); }, () => {});
    return () => { mine = false; };
  }, [follows]);

  const current = air?.current;
  const tint = useCoverTint(current?.coverUrl, server);
  const offset = useMemo(() => (air ? air.serverNow - Date.now() : 0), [air]);
  const covers = useRef<{ key: string; url: string }[]>([]);
  if (current?.coverUrl && covers.current[covers.current.length - 1]?.url !== large(current.coverUrl)) {
    covers.current = [...covers.current.slice(-1), { key: `${air!.round}`, url: large(current.coverUrl)! }];
  }

  const starts = useMemo(() => {
    let t = air ? air.startedAt + air.duration * 1000 - offset : 0;
    return (air?.queue || []).map(s => { const at = t; t += s.duration * 1000; return at; });
  }, [air, offset]);
  const playedAt = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of [...(air?.recent || [])].reverse()) m.set(r.key, r.at);
    return m;
  }, [air]);
  const inQueue = useMemo(() => new Set((air?.queue || []).map(s => s.key)), [air]);

  // ── Searching ──
  const q = query.trim();
  const isLink = /youtu\.?be/.test(q);
  useEffect(() => {
    setNotice(n => (n?.kind === 'bad' ? null : n));
    setFound(null);
    setShown(PAGE);
    setOpen('');
    if (q.length < 2) { setSearching(false); return; }
    let mine = true;
    setSearching(true);
    // A moment after the typing stops
    const timer = setTimeout(() => {
      api<{ results: Found[] }>(`find?from=${source}&q=${encodeURIComponent(q)}`)
        .then(d => { if (mine) setFound(d.results); }, e => { if (mine) failed(e); })
        .finally(() => { if (mine) setSearching(false); });
    }, 600);
    return () => { mine = false; clearTimeout(timer); };
  }, [q, source, failed]);
  const chooseSource = (s: Source) => {
    setSource(s);
    try { localStorage.setItem(SOURCE, s); } catch { /* ignore */ }
  };

  useEffect(() => {
    if (!notice || notice.kind === 'bad') return;
    const timer = setTimeout(() => setNotice(null), 7000);
    return () => clearTimeout(timer);
  }, [notice]);

  const indexed = useMemo(() => {
    const byName = (a: Song, b: Song) => a.artist.localeCompare(b.artist, 'cs') || a.title.localeCompare(b.title, 'cs');
    const favourite = (s: Song) => (s.list === 'favorite' ? 0 : 1);
    const fit = (s: Song) => fits.fits[s.key] || 0;
    // Songs of another age never follow by themselves: among those, a similar style and energy come first
    const on = (library || []).find(s => s.key === fits.on);
    const near = (s: Song) => (on ? (s.style && s.style === on.style ? 1 : 0) - Math.abs((s.energy ?? 50) - (on.energy ?? 50)) / 15 : 0);
    const orders: Record<Sort, (a: Song, b: Song) => number> = {
      fits: (a, b) => fit(b) - fit(a) || near(b) - near(a) || favourite(a) - favourite(b) || byName(a, b),
      added: (a, b) => (b.added || 0) - (a.added || 0) || favourite(a) - favourite(b) || byName(a, b),
      name: byName,
      played: (a, b) => (b.played || 0) - (a.played || 0) || byName(a, b),
      year: (a, b) => (b.year || 0) - (a.year || 0) || byName(a, b)
    };
    return [...(library || [])].sort(orders[sort]).map(s => ({ s, text: plain(`${s.artist} ${s.title} ${s.artist}`) }));
  }, [library, sort, sort === 'fits' ? fits : null]);
  const favorites = useMemo(() => (library || []).filter(s => s.list === 'favorite').length, [library]);
  const visible = useMemo(() => {
    const words = isLink ? [] : plain(q).split(/\s+/).filter(Boolean);
    const matches = (text: string) => words.every(w => text.includes(w));
    if (filter === 'removed') return removed.filter(s => matches(plain(`${s.artist} ${s.title}`)));
    return indexed.filter(x => (filter === 'all' || x.s.list === filter) && matches(x.text) && FACETS.every(f => !narrow[f.id] || f.of(x.s) === narrow[f.id])).map(x => x.s);
  }, [indexed, removed, filter, q, isLink, narrow]);
  // How many songs each choice would leave, with the other choices kept. An older radio does not send everything.
  const facets = useMemo(() => FACETS.map(f => {
    const n: Record<string, number> = {};
    let known = false;
    for (const { s } of indexed) {
      const v = f.of(s);
      if (!v) continue;
      known = true;
      if ((filter === 'all' || s.list === filter) && FACETS.every(o => o === f || !narrow[o.id] || o.of(s) === narrow[o.id])) n[v] = (n[v] || 0) + 1;
    }
    return { ...f, n, known };
  }).filter(f => f.known), [indexed, filter, narrow]);
  const narrowed = Object.values(narrow).some(Boolean);

  // ── What can be done ──
  const act = async (key: string, work: () => Promise<void>) => {
    if (busy.has(key)) return;
    setBusy(b => new Set(b).add(key));
    try { await work(); } catch (err) { failed(err); }
    setBusy(b => { const n = new Set(b); n.delete(key); return n; });
  };
  const queueAct = async (path: string, body: object, undo?: string) => {
    try {
      showAir((await api<{ air: Air }>(path, body)).air);
      if (undo) say({ text: undo, undo: () => void queueAct('queue/back', {}) });
    } catch (e) { failed(e); void reloadAir(); }
  };
  const enqueue = (s: Tune, first: boolean, from?: Element) => act(`q${s.key}`, async () => {
    const r = await api<{ uid: number; warning?: string; air: Air }>('queue/add', s.list ? { key: s.key, first } : { ...s, key: undefined, first });
    if (from) fly(from);
    showAir(r.air);
    say({ text: tr(first ? '{x} hraje jako další.' : '{x} je ve frontě.', { x: s.title }) + (r.warning ? ` ${warned(r.warning)}` : ''), kind: r.warning ? 'warn' : undefined, undo: () => void queueAct('queue/remove', { uid: r.uid }) });
  });
  const run = (path: string, text = '') => act(path, async () => { await api(path, {}); await reloadAir(); if (text) say({ text }); });

  const put = (song: Song) => {
    setLibrary(list => [...(list || []).filter(s => s.key !== song.key), song]);
    setRemoved(list => list.filter(s => s.key !== song.key));
  };
  const mark = (key: string, list?: List, id?: string) => setFound(f => f && f.map(s => (s.key === key || (id && s.id === id) ? { ...s, key, list } : s)));

  const save = (s: Tune, list: List) => act(s.key, async () => {
    const { song } = s.list ? await api<{ song: Song }>('move', { key: s.key, list }) : await api<{ song: Song }>('add', { ...s, list });
    put(song);
    mark(song.key, list, s.id);
    void reloadAir();
    say({ text: tr(s.list ? (list === 'favorite' ? '{x} je teď v oblíbených.' : '{x} je teď v normálních.') : list === 'favorite' ? '{x} je uložená v oblíbených.' : '{x} je uložená v normálních.', { x: song.title }) });
  });
  const restore = (s: Song) => act(s.key, async () => {
    const { song } = await api<{ song: Song }>('restore', { key: s.key });
    put(song);
    mark(s.key, song.list);
    say({ text: tr('{x} je zpátky.', { x: song.title }) });
  });
  const remove = (s: Song) => act(s.key, async () => {
    await api('remove', { key: s.key });
    setLibrary(list => (list || []).filter(x => x.key !== s.key));
    setRemoved(list => [s, ...list]);
    mark(s.key);
    void reloadAir();
    say({ text: tr('{x} už rádio samo hrát nebude.', { x: s.title }), undo: () => void restore(s) });
  });

  // ── Pieces used in several places ──
  const star = (s: Tune) => (
    <button type="button" className="ad-star" aria-pressed={s.list === 'favorite'} disabled={busy.has(s.key)} onClick={() => save(s, s.list === 'favorite' ? 'normal' : 'favorite')} title={s.list === 'favorite' ? tr('Dát do normálních') : tr('Dát do oblíbených')} aria-label={tr('Oblíbená: {x}', { x: s.title })}>
      <Star size={18} aria-hidden /><span>{tr('Oblíbená')}</span>
    </button>
  );
  const again = (s: Tune, label = tr('Do fronty')) => (
    <button type="button" className="ad-icon" disabled={busy.has(`q${s.key}`)} onClick={e => enqueue(s, false, e.currentTarget)} aria-label={`${label}: ${s.title}`} title={label}><ListPlus size={19} /></button>
  );
  const row = (s: Song | Found, about: ReactNode, saved: boolean) => {
    const at = playedAt.get(s.key) || s.played;
    const id = saved ? s.key : s.id!;
    const wait = busy.has(s.key);
    return (
      <li key={id} className="ad-row" data-open={open === id}>
        <Cover url={s.coverUrl} />
        <Name song={s}>
          {about}
          {current?.key === s.key ? <em>{tr('právě hraje')}</em> : inQueue.has(s.key) ? <em>{tr('ve frontě')}</em> : at ? <i>{tr('hrála {x}', { x: ago(at) })}</i> : null}
        </Name>
        <button type="button" className="ad-add" disabled={busy.has(`q${s.key}`)} onClick={e => enqueue(s, false, e.currentTarget)} aria-label={tr('Přidat {x} do fronty', { x: s.title })}><ListPlus size={19} aria-hidden /><span>{tr('Do fronty')}</span></button>
        <button type="button" className="ad-icon ad-dots" aria-expanded={open === id} onClick={() => setOpen(o => (o === id ? '' : id))} aria-label={tr('Další možnosti: {x}', { x: s.title })}><MoreHorizontal size={20} /></button>
        <span className="ad-more">
          <button type="button" className="ad-first" disabled={busy.has(`q${s.key}`)} onClick={e => enqueue(s, true, e.currentTarget)} title={tr('Na začátek fronty')} aria-label={tr('Pustit {x} jako další', { x: s.title })}><ListStart size={19} aria-hidden /><span>{tr('Jako další')}</span></button>
          {s.list ? star(s) : (
            <span className="ad-save" role="group" aria-label={tr('Uložit {x}', { x: s.title })}>
              {wait ? <span>{tr('Ukládám…')}</span> : <>
                <span>{tr('Uložit do')}</span>
                <button type="button" onClick={() => save(s, 'favorite')}>{tr('oblíbených')}</button>
                <button type="button" onClick={() => save(s, 'normal')}>{tr('normálních')}</button>
              </>}
            </span>
          )}
          {saved && <button type="button" className="ad-bin" disabled={wait} onClick={() => remove(s as Song)} title={tr('Odebrat z rádia')} aria-label={tr('Odebrat {x} z rádia', { x: s.title })}><Trash2 size={18} aria-hidden /><span>{tr('Odebrat')}</span></button>}
        </span>
      </li>
    );
  };

  const total = library?.length || 0;
  const filters: [Filter, string, number][] = [
    ['all', tr('Všechny'), total],
    ['favorite', tr('Oblíbené'), favorites],
    ['normal', tr('Normální'), total - favorites],
    ['removed', tr('Odebrané'), removed.length]
  ];
  const limit = q && shown === PAGE ? 6 : shown;
  const queue = air?.queue || [];
  const queueLasts = Math.round(queue.reduce((t, s) => t + s.duration, 0) / 60);

  return (
    <div className="ad-studio" data-tab={tab} style={{ '--hue': tint.hue, '--strength': tint.strength } as CSSProperties}>
      <aside className="ad-air" aria-label={tr('Vysílání')}>
        <div className="ad-cover" aria-hidden>{covers.current.map(c => <img key={c.key + c.url} src={c.url} alt="" referrerPolicy="no-referrer" />)}</div>
        {air && current ? (
          <>
            <div className="ad-now">
              <div>
                <Swap as="h2" text={current.title} />
                <Swap as="p" text={current.artist} />
              </div>
              {current.list ? star(current) : <button type="button" className="ad-star" disabled={busy.has(current.key)} onClick={() => save(current, 'favorite')} title={tr('Uložit do oblíbených')} aria-label={tr('Uložit {x} do oblíbených', { x: current.title })}><Star size={18} aria-hidden /></button>}
            </div>
            <Progress air={air} offset={offset} />
            {((air.likes || 0) + (air.dislikes || 0)) > 0 && (
              <p className="ad-crowd" role="status"><ThumbsUp size={17} aria-hidden /><b key={`l${air.likes}`} aria-label={tr('Líbí se: {x}', { x: air.likes ?? 0 })}>{air.likes}</b><ThumbsDown size={17} aria-hidden /><b key={`d${air.dislikes}`} aria-label={tr('Nelíbí se: {x}', { x: air.dislikes ?? 0 })}>{air.dislikes}</b></p>
            )}
            <div className="ad-controls">
              <button type="button" className="ad-skip" disabled={busy.has('skip')} onClick={() => run('skip')}><SkipForward size={18} aria-hidden />{' '}{tr('Přeskočit všem')}</button>
              <button type="button" className="ad-speak" disabled={busy.has('speak')} onClick={() => run('speak', tr('Hláška hraje všem posluchačům.'))}><Mic2 size={18} aria-hidden />{' '}{tr('Hláška')}</button>
            </div>
            {air.changingTo && <p className="ad-changing" role="status">{tr('Právě se přechází na {x}', { x: air.changingTo })}</p>}

            <section>
              <header>
                <h3 data-landing>{tr('Fronta')}</h3>
                {queue.length > 0 && <><span>{songs(queue.length)}, {queueLasts} min</span>
                  <button type="button" onClick={() => queueAct('queue/clear', {}, tr('Fronta je prázdná.'))}>{tr('Vyprázdnit')}</button></>}
              </header>
              {queue.length > 0 ? <QueueList items={queue} starts={starts} act={queueAct} />
                : <p>{tr('Nic tu nečeká, další písničku vybere hlasování. Najdi si nějakou a dej ji sem.')}</p>}
            </section>

            {air.vote.length > 0 && (
              <section>
                <header><h3>{tr('Hlasování')}</h3><span>{queue.length > 0 ? tr('až po frontě') : tr('rozhodne o další')}</span></header>
                <ul className="ad-list">
                  {air.vote.map(s => (
                    <li key={s.id} data-leads={s.leads}>
                      <Cover url={s.coverUrl} />
                      <Name song={s}>{s.artist}{s.leads ? <em>{tr('zatím vede')}</em> : null}</Name>
                      <b className="ad-votes" key={s.votes} aria-label={tr('Hlasů: {x}', { x: s.votes })}>{s.votes}</b>
                      {again(s)}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {air.recent.length > 0 && (
              <details>
                <summary><h3>{tr('Hrálo naposledy')}</h3><ChevronDown size={18} aria-hidden /></summary>
                <ul className="ad-list">
                  {air.recent.map(s => (
                    <li key={s.at}>
                      <Cover url={s.coverUrl} />
                      <Name song={s}>{s.artist}, {clock(s.at)}</Name>
                      {again(s, 'Znovu do fronty')}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </>
        ) : <p className="ad-changing">{air ? tr('Rádio se právě rozjíždí.') : tr('Spojuji se s rádiem…')}</p>}
      </aside>

      <div className="ad-songs">
        <header className="ad-head">
          <h1>{tr('Správa rádia')}</h1>
          {air && <p>{people(air.listeners)}, {tr(air.mood).toLowerCase()}</p>}
          <a href="#" title={tr('Zpátky do rádia')}><Radio size={18} aria-hidden /><span>{tr('Zpátky do rádia')}</span></a>
          <button type="button" onClick={() => { api('logout', {}).catch(() => {}).finally(onSignedOut); }} title={tr('Odhlásit')}><LogOut size={18} aria-hidden /><span>{tr('Odhlásit')}</span></button>
        </header>

        <div className="ad-search">
          <Search size={21} aria-hidden />
          <input ref={searchBox} type="text" value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') setQuery(''); }} placeholder={tr('Najdi písničku, nebo vlož odkaz')} aria-label={tr('Hledat písničku')} enterKeyHint="search" autoComplete="off" spellCheck={false} autoFocus={matchMedia('(min-width: 900px)').matches} />
          {query && <button type="button" onClick={() => { setQuery(''); searchBox.current?.focus(); }} aria-label={tr('Smazat hledání')}><X size={20} /></button>}
          <span className="ad-switch" role="group" aria-label={tr('Kde hledat nové písničky')} data-at={source}>
            {SOURCES.map(([id, name]) => <button key={id} type="button" aria-pressed={source === id} onClick={() => chooseSource(id)}>{name}</button>)}
          </span>
        </div>

        {q.length >= 2 && (
          <section className="ad-section" aria-busy={searching}>
            <h2>{isLink ? 'Z odkazu' : `Na ${source === 'music' ? 'YT Music' : 'YouTube'}`}</h2>
            {searching ? <ul aria-label={tr('Hledám')}>{[0, 1, 2, 3].map(i => <li key={i} className="ad-row ad-blank"><span /><span /></li>)}</ul>
              : found && found.length > 0 ? <ul>{found.map(r => row(r, <>{r.artist}, {minutes(r.duration)}{r.list ? <em>{r.list === 'favorite' ? tr('v oblíbených') : tr('v normálních')}</em> : r.otherVersion ? <i>{tr('v rádiu je {x}', { x: r.otherVersion })}</i> : null}</>, false))}</ul>
                : found && <p>{source === 'music' ? tr('Tady nic není. Zkus přepnout na YouTube.') : tr('Tady nic není. Zkus přepnout na YT Music.')}</p>}
          </section>
        )}

        {!isLink && (
          <section className="ad-section">
            <h2>{q ? tr('Uložené v rádiu') : tr('Písničky v rádiu')}</h2>
            <div className="ad-bar">
              <div className="ad-filters" role="group" aria-label={tr('Co ukázat')}>
                {filters.map(([id, name, n]) => (
                  <button key={id} type="button" aria-pressed={filter === id} onClick={() => { setFilter(id); setShown(PAGE); }}>{name} <span>{count(n)}</span></button>
                ))}
              </div>
              {filter !== 'removed' && (
                <label className="ad-sort"><span>{tr('Řadit')}</span>
                  <select value={sort} onChange={e => { setSort(e.target.value as Sort); setShown(PAGE); }}>{SORTS.map(([id, name]) => <option key={id} value={id}>{tr(name)}</option>)}</select>
                  <ChevronDown size={16} aria-hidden />
                </label>
              )}
            </div>
            {library && filter !== 'removed' && (
              <div className="ad-facets" role="group" aria-label={tr('Zúžit výběr')}>
                {facets.map(f => (
                  <label key={f.id} data-on={Boolean(narrow[f.id]) || undefined}>
                    <select aria-label={tr(f.all)} value={narrow[f.id] || ''} onChange={e => { const v = e.target.value; setNarrow(o => ({ ...o, [f.id]: v })); setShown(PAGE); }}>
                      <option value="">{tr(f.all)}</option>
                      {f.options.filter(([v]) => f.n[v] || narrow[f.id] === v).map(([v, name]) => <option key={v} value={v}>{tr(name)} ({count(f.n[v] || 0)})</option>)}
                    </select>
                    <span aria-hidden>{tr(f.options.find(([v]) => v === narrow[f.id])?.[1] || f.all)}</span>
                    <ChevronDown size={16} aria-hidden />
                  </label>
                ))}
                {narrowed && <button type="button" onClick={() => { setNarrow({}); setShown(PAGE); }}><X size={16} aria-hidden />{' '}{tr('Zrušit výběr')}</button>}
                {narrowed && <p role="status" key={visible.length}>{songs(visible.length)}</p>}
              </div>
            )}
            {library && sort === 'fits' && fits.on && filter !== 'removed' && !q && current && (
              <p className="ad-after">{tr(visible.length > 0 && (fits.fits[visible[0].key] || 0) < 25 ? 'Po písničce {x} z toho nic přímo nesedí. Nahoře je to nejbližší.' : 'Nahoře je, co by se hodilo po písničce {x}.').split('{x}').map((part, i) => <Fragment key={i}>{i > 0 && <b>{(last || current).title}</b>}{part}</Fragment>)}</p>
            )}
            {!library ? <p>{notice?.kind === 'bad' ? '' : tr('Načítám písničky…')}</p> : visible.length === 0 ? (
              <p>{q ? tr('Uložená tu taková není.') : filter === 'removed' ? tr('Nic odebraného tu není.') : narrowed ? tr('Takovou písničku tu nemáš. Zkus některý výběr zrušit.') : tr('Zatím tu nic není.')}</p>
            ) : (
              <ul key={`${filter}${sort}${Object.values(narrow).join()}${sort === 'fits' ? fits.on : ''}`}>
                {visible.slice(0, limit).map(s => filter === 'removed' ? (
                  <li key={s.key} className="ad-row">
                    <Cover url={s.coverUrl} />
                    <Name song={s} />
                    <button type="button" className="ad-add ad-back" disabled={busy.has(s.key)} onClick={() => restore(s)} aria-label={tr('Vrátit {x} do rádia', { x: s.title })}><Undo2 size={18} aria-hidden /><span>{tr('Vrátit')}</span></button>
                  </li>
                ) : row(s, <>{s.artist}{s.year ? `, ${s.year}` : ''}{sort === 'fits' && (fits.fits[s.key] || 0) >= 70 ? <em>{tr('skvěle sedí')}</em> : s.trending ? <em>{tr('v žebříčcích')}</em> : null}{s.taste ? <i>{s.taste === 'liked' ? tr('lidi ji mají rádi') : tr('lidem se nelíbí')}</i> : null}</>, true))}
              </ul>
            )}
            {visible.length > limit && <button type="button" className="ad-rest" onClick={() => setShown(n => n + PAGE)}>{tr('Ukázat další, celkem {n}', { n: count(visible.length) })}</button>}
          </section>
        )}
      </div>

      <nav className="ad-tabs" aria-label={tr('Části správy')}>
        <button type="button" aria-pressed={tab === 'songs'} onClick={() => { setTab('songs'); scrollTo(0, 0); }}><Search size={20} aria-hidden />{' '}{tr('Písničky')}</button>
        <button type="button" data-landing aria-pressed={tab === 'air'} onClick={() => { setTab('air'); scrollTo(0, 0); }}><Radio size={20} aria-hidden />{' '}{tr('Vysílání')}{queue.length > 0 && <b key={queue.length}>{queue.length}</b>}</button>
      </nav>

      {notice && (
        <div className="ad-notice" key={notice.n} data-kind={notice.kind} role={notice.kind === 'bad' ? 'alert' : 'status'}>
          {notice.kind && <TriangleAlert size={19} aria-hidden />}
          <span>{notice.text}</span>
          {notice.undo && <button type="button" onClick={() => { const undo = notice.undo!; setNotice(null); undo(); }}>{tr('Vrátit')}</button>}
          <button type="button" onClick={() => setNotice(null)} aria-label={tr('Zavřít zprávu')}><X size={18} /></button>
        </div>
      )}
    </div>
  );
}

export default function Admin() {
  const lang = useLang();
  const [inside, setInside] = useState(() => Boolean(readToken()));
  const signedOut = useCallback(() => { localStorage.removeItem(TOKEN); setInside(false); }, []);
  useEffect(() => { document.title = `${tr('Správa rádia')}, Magixly FM`; }, [lang]);
  return <main className="ad">{inside ? <Studio onSignedOut={signedOut} /> : <Login onDone={() => setInside(true)} />}</main>;
}
