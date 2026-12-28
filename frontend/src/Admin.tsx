import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ListStart, Mic2, Search, SkipForward, Star, Trash2, Undo2, X } from 'lucide-react';
import { getInitialBackendUrl, getOwnBackendUrl } from './serverUrl';
import type { RadioState } from './types';
import './admin.css';

type List = 'favorite' | 'normal';
type Filter = 'all' | List | 'removed';
type Source = 'music' | 'youtube';

interface Song {
  key: string;
  title: string;
  artist: string;
  year?: number;
  coverUrl?: string;
  list: List;
  trending?: boolean;
  added?: number;
}

/** A song from the internet; `list` says it is already in the radio. */
interface Found {
  key: string;
  title: string;
  artist: string;
  duration: number;
  coverUrl?: string;
  id: string;
  music?: boolean;
  album?: string;
  list?: List;
  otherVersion?: string;
}

const PAGE = 60;
const SOURCES: [Source, string][] = [['music', 'YT Music'], ['youtube', 'YouTube']];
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
const count = (n: number) => n.toLocaleString('cs-CZ');
const minutes = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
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
  } catch { throw new ApiError('Rádio neodpovídá. Zkontroluj, že běží.', 0); }
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new ApiError(data?.error || 'Server téhle stránce nerozumí. Restartuj rádio.', res.status);
  return data as T;
}

function Cover({ url }: { url?: string }) {
  return url ? <img src={small(url)} alt="" referrerPolicy="no-referrer" loading="lazy" width={48} height={48} /> : <span className="ad-nocover" />;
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
    if (choosing && password !== again) { setError('Hesla se neshodují.'); return; }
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
        <h1>Je to tvoje rádio?</h1>
        <p>Tenhle odkaz vede na server {server}. Heslo zadej, jen když tu adresu znáš.</p>
        <button type="button" className="ad-main" onClick={() => setTrusted(true)}>Ano, je to moje</button>
        <a href="#">Zpátky do rádia</a>
      </div>
    );
  }

  return (
    <form className="ad-login" onSubmit={submit}>
      <h1>{choosing ? 'Zvol si heslo' : 'Správa písniček'}</h1>
      {choosing && !status.canChoose ? (
        <p>Heslo ještě není zvolené. Otevři tuhle stránku na počítači, kde běží rádio.</p>
      ) : status && (
        <>
          {choosing && <p>Budeš se jím přihlašovat do správy. Aspoň 8 znaků.</p>}
          <label htmlFor="ad-password">Heslo</label>
          <input id="ad-password" type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete={choosing ? 'new-password' : 'current-password'} minLength={choosing ? 8 : undefined} required autoFocus />
          {choosing && (
            <>
              <label htmlFor="ad-again">Heslo ještě jednou</label>
              <input id="ad-again" type="password" value={again} onChange={e => setAgain(e.target.value)} autoComplete="new-password" required />
            </>
          )}
          <button type="submit" className="ad-main" disabled={busy}>{choosing ? 'Uložit heslo' : 'Přihlásit se'}</button>
        </>
      )}
      {error && <p className="ad-error" role="alert">{error}</p>}
      <a href="#">Zpátky do rádia</a>
    </form>
  );
}

/** What is on air: skipping for everybody and the song picked to play next. */
function OnAir({ state, reload, failed, done }: { state: RadioState | null; reload: () => Promise<void>; failed: (e: unknown) => void; done: (text: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [, tick] = useState(0);
  const offset = useMemo(() => (state ? state.serverNow - Date.now() : 0), [state]);
  useEffect(() => { const t = setInterval(() => tick(n => n + 1), 1000); return () => clearInterval(t); }, []);

  const run = async (path: string, text = '') => {
    setBusy(true);
    try { await api(path, {}); await reload(); if (text) done(text); } catch (e) { failed(e); }
    setBusy(false);
  };
  const now = state?.currentTrack;
  if (!state || !now) return null;
  const at = Math.min(state.duration, Math.max(0, Math.floor((Date.now() + offset - state.startedAt) / 1000)));
  const next = state.chosenNext || state.nextTrack;
  const votes = Object.values(state.songVoteCounts).reduce((a, b) => a + b, 0);

  return (
    <section className="ad-air" aria-label="Vysílání">
      <div className="ad-air-item">
        <Cover url={now.coverUrl} />
        <span className="ad-name">
          <span>Teď hraje, {minutes(at)} z {minutes(Math.round(state.duration))}</span>
          <b>{now.title}</b>
          <span>{now.artist}</span>
        </span>
      </div>
      <div className="ad-air-item">
        <Cover url={next?.coverUrl} />
        <span className="ad-name">
          <span>{state.chosenNext ? 'Další, vybraná tebou' : votes > 0 ? 'Další, podle hlasování' : 'Další, podle algoritmu'}</span>
          <b>{next?.title || 'Připravuje se'}</b>
          <span>{next?.artist}</span>
        </span>
        {state.chosenNext && <button type="button" className="ad-icon" disabled={busy} onClick={() => run('next/cancel')} aria-label="Zrušit výběr další písničky" title="Zrušit výběr"><X size={18} /></button>}
      </div>
      <div className="ad-air-buttons">
      <button type="button" className="ad-speak" disabled={busy} onClick={() => run('speak', 'Hláška hraje všem posluchačům.')}><Mic2 size={18} aria-hidden /> Pustit hlášku</button>
      <button type="button" className="ad-skip" disabled={busy} onClick={() => run('skip')}><SkipForward size={18} aria-hidden /> Přeskočit pro všechny</button>
      </div>
    </section>
  );
}

function Library({ onSignedOut }: { onSignedOut: () => void }) {
  const [songs, setSongs] = useState<Song[] | null>(null);
  const [removed, setRemoved] = useState<Song[]>([]);
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [found, setFound] = useState<Found[] | null>(null);
  const [source, setSource] = useState<Source>(readSource);
  const [searching, setSearching] = useState(false);
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState<{ text: string; bad?: boolean; undo?: Song } | null>(null);
  const [air, setAir] = useState<RadioState | null>(null);
  const [choosing, setChoosing] = useState('');
  const searchBox = useRef<HTMLInputElement>(null);

  const failed = useCallback((err: unknown) => {
    const e = err as ApiError;
    if (e.status === 401) onSignedOut();
    else setNotice({ text: e.message, bad: true });
  }, [onSignedOut]);

  useEffect(() => {
    api<{ songs: Song[]; removed: Song[] }>('songs').then(d => { setSongs(d.songs); setRemoved(d.removed); }, failed);
  }, [failed]);

  const reloadAir = useCallback(async () => {
    try { const r = await fetch(`${server}/api/state`); if (r.ok) setAir(await r.json()); } catch { /* tried again in a moment */ }
  }, []);
  useEffect(() => {
    void reloadAir();
    const timer = setInterval(reloadAir, 2500);
    return () => clearInterval(timer);
  }, [reloadAir]);

  const q = query.trim();
  const isLink = /youtu\.?be/.test(q);

  // Look on the internet a moment after the typing stops
  useEffect(() => {
    setNotice(n => (n?.bad ? null : n));
    setFound(null);
    setShown(PAGE);
    if (q.length < 2) { setSearching(false); return; }
    let current = true;
    setSearching(true);
    const timer = setTimeout(() => {
      api<{ results: Found[] }>(`find?from=${source}&q=${encodeURIComponent(q)}`)
        .then(d => { if (current) setFound(d.results); }, e => { if (current) failed(e); })
        .finally(() => { if (current) setSearching(false); });
    }, 600);
    return () => { current = false; clearTimeout(timer); };
  }, [q, source, failed]);

  const chooseSource = (s: Source) => {
    setSource(s);
    try { localStorage.setItem(SOURCE, s); } catch { /* ignore */ }
  };

  useEffect(() => {
    if (!notice || notice.bad) return;
    const timer = setTimeout(() => setNotice(null), 7000);
    return () => clearTimeout(timer);
  }, [notice]);

  const indexed = useMemo(() => {
    const order = (s: Song) => (s.list === 'favorite' ? 0 : 1);
    return (songs || [])
      .map(s => ({ s, text: plain(`${s.artist} ${s.title} ${s.artist}`) }))
      .sort((a, b) => (b.s.added || 0) - (a.s.added || 0) || order(a.s) - order(b.s) || a.s.artist.localeCompare(b.s.artist, 'cs') || a.s.title.localeCompare(b.s.title, 'cs'));
  }, [songs]);

  const favorites = useMemo(() => (songs || []).filter(s => s.list === 'favorite').length, [songs]);
  const visible = useMemo(() => {
    const words = isLink ? [] : plain(q).split(/\s+/).filter(Boolean);
    const matches = (text: string) => words.every(w => text.includes(w));
    if (filter === 'removed') return removed.filter(s => matches(plain(`${s.artist} ${s.title}`)));
    return indexed.filter(x => (filter === 'all' || x.s.list === filter) && matches(x.text)).map(x => x.s);
  }, [indexed, removed, filter, q, isLink]);

  const act = async (key: string, work: () => Promise<void>) => {
    if (busy.has(key)) return;
    setBusy(b => new Set(b).add(key));
    try { await work(); } catch (err) { failed(err); }
    setBusy(b => { const n = new Set(b); n.delete(key); return n; });
  };
  const put = (song: Song) => {
    setSongs(list => [...(list || []).filter(s => s.key !== song.key), song]);
    setRemoved(list => list.filter(s => s.key !== song.key));
  };
  const mark = (key: string, list?: List) => setFound(f => f && f.map(s => (s.key === key ? { ...s, list } : s)));

  const move = (key: string, list: List) => act(key, async () => {
    const { song } = await api<{ song: Song }>('move', { key, list });
    put(song);
    mark(key, list);
    setNotice({ text: `${song.title} je teď v ${list === 'favorite' ? 'oblíbených' : 'normálních'}.` });
  });
  const remove = (s: Song) => act(s.key, async () => {
    await api('remove', { key: s.key });
    setSongs(list => (list || []).filter(x => x.key !== s.key));
    setRemoved(list => [s, ...list]);
    mark(s.key);
    setNotice({ text: `${s.title} už rádio hrát nebude.`, undo: s });
  });
  const restore = (s: Song) => act(s.key, async () => {
    const { song } = await api<{ song: Song }>('restore', { key: s.key });
    put(song);
    mark(s.key, song.list);
    setNotice({ text: `${song.title} je zpátky.` });
  });
  const add = (r: Found, list: List) => act(r.id, async () => {
    const { song } = await api<{ song: Song }>('add', { ...r, list });
    put(song);
    setFound(f => f && f.map(x => (x.id === r.id || x.key === song.key ? { ...x, key: song.key, list: song.list } : x)));
    setNotice({ text: `${song.title} je přidaná do ${list === 'favorite' ? 'oblíbených' : 'normálních'}.` });
  });

  const playNext = async (s: { key: string; title: string }) => {
    setChoosing(s.key);
    try {
      await api('next', { key: s.key });
      await reloadAir();
      setNotice({ text: `${s.title} bude hrát jako další.` });
    } catch (e) { failed(e); }
    setChoosing(k => (k === s.key ? '' : k));
  };
  const nextButton = (s: { key: string; title: string }) => (
    <button type="button" className="ad-icon" disabled={choosing === s.key} data-busy={choosing === s.key} onClick={() => playNext(s)} aria-label={`Pustit ${s.title} jako další`} title={choosing === s.key ? 'Připravuji…' : 'Pustit jako další'}><ListStart size={20} /></button>
  );

  const choice = (s: { key: string; title: string; list?: List }) => (
    <span className="ad-choice" role="group" aria-label={`Kategorie: ${s.title}`}>
      <button type="button" aria-pressed={s.list === 'favorite'} disabled={busy.has(s.key)} onClick={() => s.list !== 'favorite' && move(s.key, 'favorite')}><Star size={15} aria-hidden /> Oblíbená</button>
      <button type="button" aria-pressed={s.list === 'normal'} disabled={busy.has(s.key)} onClick={() => s.list !== 'normal' && move(s.key, 'normal')}>Normální</button>
    </span>
  );

  const results = (title: string, hint: string, list: Found[]) => list.length > 0 && (
    <section className="ad-section">
      <h2>{title}</h2>
      <p>{hint}</p>
      <ul>
        {list.map(r => (
          <li key={r.id} className="ad-row" data-in={Boolean(r.list)}>
            <Cover url={r.coverUrl} />
            <span className="ad-name">
              <b>{r.title}</b>
              <span>{r.artist}, {minutes(r.duration)}{r.album && r.album !== r.title ? `, ${r.album}` : ''}</span>
              {r.list ? <em>Už tam je, v {r.list === 'favorite' ? 'oblíbených' : 'normálních'}</em>
                : r.otherVersion && <em>V rádiu je jiná verze: {r.otherVersion}</em>}
            </span>
            {r.list ? <>{nextButton(r)}{choice(r)}</> : busy.has(r.id) ? <span className="ad-wait">Přidávám…</span> : (
              <span className="ad-add">
                <button type="button" onClick={() => add(r, 'favorite')} aria-label={`Přidat ${r.title} do oblíbených`}><Star size={15} aria-hidden /> Do oblíbených</button>
                <button type="button" onClick={() => add(r, 'normal')} aria-label={`Přidat ${r.title} do normálních`}>Do normálních</button>
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );

  const total = songs?.length || 0;
  const filters: [Filter, string, number][] = [
    ['all', 'Všechny', total],
    ['favorite', 'Oblíbené', favorites],
    ['normal', 'Normální', total - favorites],
    ['removed', 'Odebrané', removed.length]
  ];

  return (
    <div className="ad-page">
      <header className="ad-head">
        <h1>Správa písniček</h1>
        <a href="#">Zpátky do rádia</a>
        <button type="button" onClick={() => { api('logout', {}).catch(() => {}).finally(onSignedOut); }}>Odhlásit</button>
      </header>

      <OnAir state={air} reload={reloadAir} failed={failed} done={text => setNotice({ text })} />

      <div className="ad-search">
        <Search size={20} aria-hidden />
        <input ref={searchBox} type="text" value={query} onChange={e => setQuery(e.target.value)} placeholder="Název, interpret nebo odkaz" aria-label="Hledat písničku" autoFocus />
        {query && <button type="button" onClick={() => { setQuery(''); searchBox.current?.focus(); }} aria-label="Smazat hledání"><X size={20} /></button>}
      </div>

      <div className="ad-source">
        <span id="ad-source">Nové písničky hledat na</span>
        <span className="ad-choice" role="group" aria-labelledby="ad-source">
          {SOURCES.map(([id, name]) => <button key={id} type="button" aria-pressed={source === id} onClick={() => chooseSource(id)}>{name}</button>)}
        </span>
      </div>

      <section className="ad-section">
        <h2>V rádiu</h2>
        <p>Oblíbené hrají častěji, klidně dvakrát za den. Normální se vracejí až po několika dnech, největší hity druhý den.</p>
        <div className="ad-filters" role="group" aria-label="Co ukázat">
          {filters.map(([id, name, n]) => (
            <button key={id} type="button" aria-pressed={filter === id} onClick={() => { setFilter(id); setShown(PAGE); }}>{name} <span>{count(n)}</span></button>
          ))}
        </div>
        {!songs ? <p>{notice?.bad ? '' : 'Načítám písničky…'}</p> : visible.length === 0 && !isLink ? (
          <p>{q ? 'Tady taková písnička není.' : filter === 'removed' ? 'Nic odebraného tu není.' : 'Zatím tu nic není.'}</p>
        ) : !isLink && (
          <ul>
            {visible.slice(0, q ? Math.min(shown, shown === PAGE ? 8 : shown) : shown).map(s => (
              <li key={s.key} className="ad-row">
                <Cover url={s.coverUrl} />
                <span className="ad-name">
                  <b>{s.title}</b>
                  <span>{s.artist}{s.year ? `, ${s.year}` : ''}{s.trending ? ', teď v žebříčcích' : ''}</span>
                </span>
                {filter === 'removed' ? (
                  <button type="button" className="ad-back" disabled={busy.has(s.key)} onClick={() => restore(s)}><Undo2 size={16} aria-hidden /> Vrátit</button>
                ) : (
                  <>
                    {nextButton(s)}
                    {choice(s)}
                    <button type="button" className="ad-remove" disabled={busy.has(s.key)} onClick={() => remove(s)} aria-label={`Odebrat ${s.title}`} title="Odebrat z rádia"><Trash2 size={18} /></button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
        {!isLink && visible.length > (q && shown === PAGE ? 8 : shown) && (
          <button type="button" className="ad-more" onClick={() => setShown(n => n + PAGE)}>Ukázat další (celkem {count(visible.length)})</button>
        )}
      </section>

      {searching && <p className="ad-searching" role="status">Hledám na {source === 'music' && !isLink ? 'YT Music' : 'YouTube'}…</p>}
      {found && (isLink ? results('Přidat podle odkazu', 'Přidá se přesně tahle nahrávka.', found)
        : source === 'music' ? results('Přidat z YT Music', 'Nahrávky z alb, bez scének a mluvení. Přidá se přesně ta, kterou vybereš.', found)
          : results('Přidat z YouTube', 'Pro remixy, slowed a věci, které na YT Music nejsou. Přidá se přesně tohle video.', found))}
      {found?.length === 0 && <p className="ad-searching">{source === 'music' ? 'Na YT Music jsem nic nenašel. Zkus YouTube.' : 'Na YouTube jsem nic nenašel. Zkus YT Music.'}</p>}

      {notice && (
        <div className="ad-notice" data-bad={notice.bad} role={notice.bad ? 'alert' : 'status'}>
          <span>{notice.text}</span>
          {notice.undo && <button type="button" onClick={() => restore(notice.undo!)}>Vrátit</button>}
          <button type="button" onClick={() => setNotice(null)} aria-label="Zavřít zprávu"><X size={18} /></button>
        </div>
      )}
    </div>
  );
}

export default function Admin() {
  const [inside, setInside] = useState(() => Boolean(readToken()));
  const signedOut = useCallback(() => { localStorage.removeItem(TOKEN); setInside(false); }, []);
  useEffect(() => { document.title = 'Správa písniček, Magixly FM'; }, []);
  return <main className="ad">{inside ? <Library onSignedOut={signedOut} /> : <Login onDone={() => setInside(true)} />}</main>;
}
