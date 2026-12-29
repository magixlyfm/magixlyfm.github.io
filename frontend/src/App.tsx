import React, { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { Play, Pause, Volume2, VolumeX, Minus, Plus, Settings2, ExternalLink, Music2, ThumbsUp, ThumbsDown } from 'lucide-react';
import { heardEnough } from './heard';
import { djEngine, isCue, type Cue } from './djEngine';
import { useCoverTint } from './coverColor';
import { LyricsHelp } from './LyricsHelp';
import type { LyricsAnswer, LyricsNews } from './LyricsHelp';
import { Lyrics, type SongClock } from './Lyrics';
import { Wave, type Power } from './Wave';
import { Swap, useDeparting } from './motion';
import { ChangePoll, Floats, Glide, Mark, pulse, Reactions, Roll, type Float, type Kind } from './Crowd';
import { every } from './ticker';
import { getInitialBackendUrl } from './serverUrl';
import type { LyricLine, MixPlan, RadioState, RadioTrack } from './types';
import { LANGS, setLang, t, tn, useLang } from './i18n';

/** One playing of a song: the same one can be on twice in a row. */
const playOf = (t: RadioTrack) => (t.play ? `${t.id}~${t.play}` : t.id);
const streamUrl = (serverUrl: string, t: RadioTrack) => `${serverUrl}/stream?id=${encodeURIComponent(t.id)}${t.play ? `&play=${t.play}` : ''}`;

function getInitialLyricOffset(): number {
  try {
    const raw = localStorage.getItem('magixly-fm-lyric-offset');
    const n = raw ? parseFloat(raw) : 0;
    return Number.isFinite(n) ? Math.max(-2, Math.min(2, n)) : 0;
  } catch {
    return 0;
  }
}

function getClientId(): string {
  try {
    let id = localStorage.getItem('magixly-fm-client');
    if (!id) {
      id = `u_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
      localStorage.setItem('magixly-fm-client', id);
    }
    return id;
  } catch {
    return `u_${Math.random().toString(36).slice(2, 10)}`;
  }
}

/** YouTube Music covers accept any size in the URL; ask for a sharp one. */
function largeCover(url: string): string {
  return url.replace(/=w\d+-h\d+/, '=w1200-h1200');
}

/** Album cover. Google refuses some requests that carry a referrer, so send none and fall back to our backend proxy. */
function Cover({ url, serverUrl, alt = '' }: { url: string; serverUrl: string; alt?: string }) {
  const [failedUrl, setFailedUrl] = useState<string>('');
  if (!url) return <span className="fm-nocover" aria-hidden="true"><Music2 size={20} /></span>;
  const src = failedUrl === url ? `${serverUrl}/api/proxy-image?url=${encodeURIComponent(url)}` : url;
  return <img src={src} alt={alt} referrerPolicy="no-referrer" onError={() => setFailedUrl(url)} />;
}

/** What the replies were about lately, the last one first */
const TOLD = 'magixly-fm-told';
const readTold = (): string[] => {
  try { const t = JSON.parse(localStorage.getItem(TOLD) || '[]'); return Array.isArray(t) ? t : []; } catch { return []; }
};

type LastPool = 'last' | 'last:hit' | 'last:gem' | 'last:liked' | 'last:fast' | 'last:slow';

/** Opens and closes smoothly; what was inside stays until it is closed. */
function Folded({ open, children }: { open: boolean; children: ReactNode }) {
  const kept = useRef<ReactNode>(null);
  if (open) kept.current = children;
  return <div className="fm-late" data-open={open} inert={!open}><div>{open ? children : kept.current}</div></div>;
}

export default function App() {
  const [serverUrl, setServerUrl] = useState<string>(getInitialBackendUrl);
  const [serverInput, setServerInput] = useState<string>(getInitialBackendUrl);
  const [showSettings, setShowSettings] = useState<boolean>(false);
  const [connected, setConnected] = useState<boolean>(false);
  const [radioState, setRadioState] = useState<RadioState | null>(null);
  const [isTunedIn, setIsTunedIn] = useState<boolean>(false);
  const [sounding, setSounding] = useState<boolean>(false); // tuned in and really playing in the right place
  const soundingRef = useRef<boolean>(false);
  soundingRef.current = sounding;
  const [closing, setClosing] = useState<boolean>(false);
  const [volume, setVolume] = useState<number>(0.88);
  const [muted, setMuted] = useState<boolean>(false);
  const [lyricOffset, setLyricOffset] = useState<number>(getInitialLyricOffset);
  const [lyrics, setLyrics] = useState<LyricLine[]>([]);
  const [lyricsLoading, setLyricsLoading] = useState<boolean>(false);
  const [lyricsSynced, setLyricsSynced] = useState<boolean>(false);
  const [lyricsSource, setLyricsSource] = useState<string>('');
  const [trial, setTrial] = useState<{ play: string; lines: LyricLine[] } | null>(null);
  const lyricsNewsRef = useRef<((news: LyricsNews) => void) | null>(null);
  const [lyricsTurn, setLyricsTurn] = useState<number>(0); // other lyrics for the same song fade in like new ones

  // Thumbs and hearts rising from the player
  const [floats, setFloats] = useState<Float[]>([]);
  const floatCount = useRef<number>(0);
  const rise = (kind: Float['kind'], n = 1) => {
    if (document.hidden) return;
    const added = Array.from({ length: n }, () => ({ n: ++floatCount.current, kind }));
    setFloats(f => [...f, ...added].slice(-24));
    window.setTimeout(() => setFloats(f => f.filter(x => !added.includes(x))), 3100);
  };

  const clientId = useMemo(() => getClientId(), []);
  const socketRef = useRef<Socket | null>(null);
  const deckARef = useRef<HTMLAudioElement | null>(null);
  const deckBRef = useRef<HTMLAudioElement | null>(null);
  const activeDeckRef = useRef<'A' | 'B'>('A');
  const waitingForSwapRef = useRef<boolean>(false);
  const heldStateRef = useRef<RadioState | null>(null);
  const mixRoundRef = useRef<number>(0);
  const mixTrackRef = useRef<string>('');
  const currentTrackIdRef = useRef<string | null>(null);
  const isTunedInRef = useRef<boolean>(false);
  isTunedInRef.current = isTunedIn;
  const radioStateRef = useRef<RadioState | null>(null);
  radioStateRef.current = radioState;
  const serverClockOffsetRef = useRef<number>(0);
  const clockRef = useRef<{ trip: number; at: number } | null>(null);
  const serverNow = () => Date.now() + serverClockOffsetRef.current;

  /** Compares this device's clock with the radio's. The quickest answer is the most exact one. */
  const compareClocks = async (times: number) => {
    for (let i = 0; i < times; i++) {
      try {
        const sent = performance.now();
        const res = await fetch(`${serverUrl}/api/state`, { cache: 'no-store' });
        const trip = performance.now() - sent;
        const now = Date.now();
        const state = await res.json();
        const known = clockRef.current;
        if (state.serverNow && (!known || trip <= known.trip * 1.3 || performance.now() - known.at > 300000)) {
          serverClockOffsetRef.current = state.serverNow + trip / 2 - now;
          clockRef.current = { trip, at: performance.now() };
        }
      } catch { /* the next one */ }
      if (i < times - 1) await new Promise(r => setTimeout(r, 250));
    }
  };
  const lyricOffsetRef = useRef<number>(lyricOffset);
  lyricOffsetRef.current = lyricOffset;

  const getActiveDeckEl = () => (activeDeckRef.current === 'A' ? deckARef.current : deckBRef.current);
  const getInactiveDeckEl = () => (activeDeckRef.current === 'A' ? deckBRef.current : deckARef.current);

  const updateLyricOffset = (next: number) => {
    const clamped = Math.round(Math.max(-2, Math.min(2, next)) * 100) / 100;
    setLyricOffset(clamped);
    try { localStorage.setItem('magixly-fm-lyric-offset', String(clamped)); } catch { /* ignore */ }
  };

  /** `better` replaces lyrics that are already shown by those checked against the singing, without a blank moment. */
  const fetchLyricsForTrack = async (track: RadioTrack, better = false) => {
    let pending = false;
    if (!better) {
      setLyricsLoading(true);
      setLyrics([]);
      setLyricsSynced(false);
      setLyricsSource('');
    }
    try {
      const q = new URLSearchParams({
        id: track.id,
        artist: track.artist,
        title: track.title,
        duration: String(track.duration || 0)
      });
      const res = await fetch(`${serverUrl}/api/lyrics?${q.toString()}`);
      const data = await res.json();
      if (currentTrackIdRef.current !== playOf(track)) return;
      pending = Boolean(data.pending); // still being timed; lyrics:ready comes when it is done
      if (better && !data.success) {
        setLyrics([]);
        setLyricsSource('');
      }
      if (data.success && Array.isArray(data.lines)) {
        setLyrics(data.lines);
        setLyricsSynced(Boolean(data.synced));
        setLyricsSource(data.source || '');
      }
    } catch { /* ignore */ } finally {
      if (currentTrackIdRef.current === playOf(track)) setLyricsLoading(pending);
    }
  };

  /** Starts the song on air; the decks then keep to the live position by themselves. */
  const tuneToLive = (track: RadioTrack) => {
    if (!deckARef.current || !deckBRef.current) return;
    djEngine.init(deckARef.current, deckBRef.current);
    djEngine.resume();
    djEngine.followLive(url => {
      const state = radioStateRef.current;
      if (!state?.currentTrack || url !== streamUrl(serverUrl, state.currentTrack)) return null;
      return (serverNow() - state.startedAt) / 1000;
    });
    djEngine.tune(activeDeckRef.current, streamUrl(serverUrl, track), track.gain ?? 1);
  };

  /** Mixes the next song in. The page switches to it at the moment it takes over (at once after a skip). */
  const mixIn = (track: RadioTrack, plan: MixPlan, skip: boolean) => {
    if (!deckARef.current || !deckBRef.current) return;
    djEngine.init(deckARef.current, deckBRef.current);
    waitingForSwapRef.current = !skip;
    const deck = djEngine.mix(streamUrl(serverUrl, track), plan, skip, onDeck => {
      activeDeckRef.current = onDeck;
      waitingForSwapRef.current = false;
      if (heldStateRef.current) showState(heldStateRef.current);
    });
    if (skip) activeDeckRef.current = deck;
  };

  const showState = (state: RadioState) => {
    heldStateRef.current = null;
    radioStateRef.current = state;
    setRadioState(state);
    if (state.currentTrack && playOf(state.currentTrack) !== currentTrackIdRef.current) {
      currentTrackIdRef.current = playOf(state.currentTrack);
      fetchLyricsForTrack(state.currentTrack);
    }
    if (isTunedInRef.current && state.nextTrack && !(state.poll && !state.poll.result)) djEngine.preload(streamUrl(serverUrl, state.nextTrack));
  };

  /**
   * Makes sure that what plays is what the radio plays. A locked phone may sleep through the order to change the
   * song, or not let the second deck start; then the deck that already plays goes straight to the song on air.
   */
  const strayRef = useRef<{ since: number; url: string; asked: number }>({ since: 0, url: '', asked: 0 });
  const stayWithRadio = async () => {
    const stray = strayRef.current;
    const now = Date.now();
    if (!isTunedInRef.current || now - stray.asked < 2500) return;
    stray.asked = now;
    let state = heldStateRef.current || radioStateRef.current;
    // With the screen off the live connection may be asleep, so the radio is asked directly
    if (document.hidden || !socketRef.current?.connected) {
      try {
        const res = await fetch(`${serverUrl}/api/state?clientId=${encodeURIComponent(clientId)}`, { cache: 'no-store', signal: AbortSignal.timeout(6000) });
        if (!res.ok) return;
        state = await res.json();
      } catch { return; }
    }
    if (!state?.currentTrack || !isTunedInRef.current) return;
    const url = streamUrl(serverUrl, state.currentTrack);
    const deck = djEngine.onDeck();
    // The right song that stands still counts as well
    if (deck.url === url && !deck.silent) { stray.since = 0; return; }
    if (!stray.since || stray.url !== url) { stray.since = now; stray.url = url; return; }
    if (now - stray.since < (!document.hidden ? 14000 : deck.mixing ? 9000 : 4500)) return;
    stray.since = 0;
    djEngine.cancelMix();
    waitingForSwapRef.current = false;
    // A deck that was not let to start is no use, the other one has already played
    activeDeckRef.current = deck.silent ? (deck.id === 'A' ? 'B' : 'A') : deck.id;
    mixTrackRef.current = playOf(state.currentTrack);
    showState(state);
    tuneToLive(state.currentTrack);
  };
  const stayRef = useRef(stayWithRadio);
  stayRef.current = stayWithRadio;
  useEffect(() => {
    if (!isTunedIn) return;
    const check = () => void stayRef.current();
    const stop = every(3000, check);
    // The playing song itself keeps calling, even when every timer sleeps
    const decks = [deckARef.current, deckBRef.current];
    decks.forEach(d => d?.addEventListener('timeupdate', check));
    return () => { stop(); decks.forEach(d => d?.removeEventListener('timeupdate', check)); };
  }, [isTunedIn]);

  useEffect(() => {
    const socket = io(serverUrl, {
      auth: { clientId, knows: 'topics', can: 'queue' },
      transports: ['websocket', 'polling']
    });
    socketRef.current = socket;

    clockRef.current = null;
    void compareClocks(4);
    const clockTimer = window.setInterval(() => void compareClocks(2), 60000);
    const woken = () => { if (!document.hidden) { if (clockRef.current) clockRef.current.at = -Infinity; void compareClocks(3); } };
    document.addEventListener('visibilitychange', woken);

    socket.on('connect', () => { setConnected(true); if (isTunedInRef.current) socket.emit('tuned', true); });
    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', () => setConnected(false));

    socket.on('radio:state', (state: RadioState) => {
      if (state.serverNow && !clockRef.current) {
        serverClockOffsetRef.current = state.serverNow - Date.now();
      }
      const track = state.currentTrack;
      if (isTunedInRef.current && track && playOf(track) !== currentTrackIdRef.current) {
        // The old song can still be heard for a moment: keep showing it until the decks change over
        if (waitingForSwapRef.current && mixTrackRef.current === playOf(track)) {
          heldStateRef.current = state;
          return;
        }
        // The change was missed (the radio was restarted or the connection dropped): join the song on air
        if (mixTrackRef.current !== playOf(track)) {
          waitingForSwapRef.current = false;
          radioStateRef.current = state;
          tuneToLive(track);
        }
      }
      showState(state);
    });

    socket.on('lyrics:ready', ({ id, changed }: { id: string; changed?: boolean }) => {
      const track = radioStateRef.current?.currentTrack;
      if (track && track.id === id && currentTrackIdRef.current === playOf(track)) void fetchLyricsForTrack(track, true).then(() => { if (changed) { setTrial(null); setLyricsTurn(n => n + 1); } });
    });
    socket.on('lyrics:ask', (what) => lyricsNewsRef.current?.({ kind: 'ask', ...what }));
    socket.on('lyrics:tally', (what) => lyricsNewsRef.current?.({ kind: 'tally', ...what }));
    socket.on('lyrics:decided', (what) => lyricsNewsRef.current?.({ kind: 'decided', ...what }));

    socket.on('radio:speak', ({ pool, pick }: { pool: 'whisper' | 'station'; pick: number }) => {
      if (isTunedInRef.current) djEngine.speak(pool, pick);
    });

    // What listeners do together (backend/crowd.cjs)
    socket.on('radio:reaction', ({ kind }: { kind: Kind }) => {
      rise(kind);
      pulse(kind);
      if (isTunedInRef.current) djEngine.cue('near');
    });
    socket.on('radio:moment', ({ event, pick }: { event: 'poll' | 'era' | 'style' | 'stay' | 'love' | 'oops' | 'invite' | 'tie'; pick: number }) => {
      if (event === 'stay' || event === 'love') rise('love', event === 'love' ? 14 : 6);
      if (isTunedInRef.current) djEngine.speak(event, pick);
    });

    socket.on('radio:last', ({ event, pick, track }: { event: LastPool; pick: number; track?: RadioTrack }) => {
      if (!isTunedInRef.current || !djEngine.settled || djEngine.speaking) return;
      djEngine.speak(event, pick);
      if (!track) return;
      window.clearTimeout(lastRef.current);
      setLast({ track, answer: null });
      lastRef.current = window.setTimeout(() => setLast(null), 15000);
    });

    socket.on('vote:late', ({ id }: { id: string }) => {
      window.clearTimeout(lateRef.current);
      setLate({ id, n: Date.now() });
      lateRef.current = window.setTimeout(() => setLate(null), 7000);
      // The change itself may be talking: then right after it
      const say = (tries: number) => {
        if (!isTunedInRef.current) return;
        if (!djEngine.speaking) djEngine.cue('late');
        else if (tries) lateSayRef.current = window.setTimeout(say, 400, tries - 1);
      };
      window.clearTimeout(lateSayRef.current);
      lateSayRef.current = window.setTimeout(say, 260, 14);
    });

    socket.on('radio:mix', (evt: { roundId: number; nextTrack: RadioTrack; skip: boolean; mix: MixPlan }) => {
      if (!evt?.nextTrack || !evt.mix) return;
      mixRoundRef.current = evt.roundId;
      mixTrackRef.current = playOf(evt.nextTrack);
      if (evt.mix.change) rise(evt.mix.change, 12);
      if (isTunedInRef.current) mixIn(evt.nextTrack, evt.mix, evt.skip);
    });

    // Only an older backend sends this without a mix plan
    socket.on('radio:transition', (evt: { nextTrack: RadioTrack; roundId: number }) => {
      if (!evt?.nextTrack || !isTunedInRef.current || mixRoundRef.current === evt.roundId) return;
      mixIn(evt.nextTrack, { kind: 'fade', at: 0, swapIn: 0.1, beats: 0, rate: 1, outBeat: 0.5, bars: [], trimOut: 1, trimIn: evt.nextTrack.gain ?? 1 }, true);
    });

    return () => {
      clearInterval(clockTimer);
      document.removeEventListener('visibilitychange', woken);
      socket.disconnect();
      socketRef.current = null;
    };
  }, [serverUrl, clientId]);

  // Every press answers with a sound; now and then somebody even says something
  /** Voted when the next song was on its way already */
  const [late, setLate] = useState<{ id: string; n: number } | null>(null);
  const lateRef = useRef(0);
  /** The song before, while people are asked about it */
  const [last, setLast] = useState<{ track: RadioTrack; answer: Kind | null } | null>(null);
  const lastRef = useRef(0);
  const lateSayRef = useRef(0);
  const thankedRef = useRef<{ at: number; play: string }>({ at: 0, play: '' });
  const thankRef = useRef(0);
  /** How many times a dislike of this song has been taken back: the radio has something new to say each time. */
  const undoneRef = useRef<{ play: string; n: number }>({ play: '', n: 0 });
  /** An answer that fits the song. What was talked about lately waits, also after the page was closed; now and then just a simple one. */
  const fitting = (what: 'l' | 'd' | 'v', topics: string[], simple: Cue, plain: number): Cue => {
    const hour = new Date().getHours();
    const dark = hour >= 20 || hour < 5;
    const told = readTold();
    const list = topics
      .filter(a => (a === 'night' ? dark : a === 'sunny' ? !dark : true))
      .map(a => (a === 'top' && !isCue(`${what}_top`) ? `${what}_hit` : `${what}_${a}`))
      .filter(isCue)
      .map(cue => ({ cue, topic: cue.slice(2), at: told.indexOf(cue.slice(2)) }))
      .filter(c => c.at !== 0);
    if (!list.length || Math.random() < plain) return simple;
    // Any of the two that were not talked about for the longest time
    const age = (at: number) => (at < 0 ? 99 + Math.random() : at);
    const best = list.map(c => ({ ...c, age: age(c.at) })).sort((a, b) => b.age - a.age).slice(0, 2);
    const { cue, topic } = best[Math.floor(Math.random() * best.length)];
    try { localStorage.setItem(TOLD, JSON.stringify([topic, ...told.filter(t => t !== topic)].slice(0, 12))); } catch { /* ignore */ }
    return cue;
  };
  const replyTo = (now: Kind): Cue => {
    const about = radioStateRef.current?.currentTrack?.about ?? [];
    return now === 'like' ? fitting('l', about, 'thanks', 0.06) : fitting('d', about, 'noted', 0.08);
  };
  /** By the song somebody voted for, and by what their vote changed. */
  const replyToVote = (id: string, mine: string | null | undefined): Cue => {
    const s = radioStateRef.current;
    const song = s?.songCandidates.find(c => c.id === id);
    if (!s || !song) return 'voted';
    const others = Object.entries(s.songVoteCounts).map(([c, n]) => [c, n - (c === mine ? 1 : 0)] as const);
    const now = (others.find(([c]) => c === id)?.[1] ?? 0) + 1;
    const best = Math.max(0, ...others.filter(([c]) => c !== id).map(([, n]) => n));
    const stands = best === 0 && now === 1 ? 'first' : now === best + 1 ? 'lead' : now < best ? 'behind' : '';
    return fitting('v', [...(song.about ?? []), ...(stands ? [stands] : [])], 'voted', 0.06);
  };
  const react = (kind: Kind, now: Kind | null) => {
    window.clearTimeout(thankRef.current);
    socketRef.current?.emit('react', kind);
    djEngine.cue(now ?? 'undo');
    const play = radioStateRef.current?.currentTrack ? playOf(radioStateRef.current.currentTrack) : '';
    if (undoneRef.current.play !== play) undoneRef.current = { play, n: 0 };
    const say = (what: Cue, wait: number) => { thankRef.current = window.setTimeout(() => { if (!djEngine.speaking) djEngine.cue(what); }, wait); };
    if (!now) {
      // A dislike by mistake: nothing happens and somebody says so. With the question open the radio answers to all.
      if (kind !== 'dislike') return;
      const n = ++undoneRef.current.n;
      if (!radioStateRef.current?.poll) say(n === 1 ? 'back' : n === 2 ? 'back2' : 'back3', 320);
      return;
    }
    pulse(now);
    if (now === 'dislike' && undoneRef.current.n) { // the same thumb again
      if (!radioStateRef.current?.poll) say(undoneRef.current.n === 1 ? 'again2' : 'again3', 420);
      return;
    }
    const thanked = thankedRef.current;
    if (Date.now() - thanked.at < (play === thanked.play ? 25000 : 8000)) return;
    // The radio itself may have something to say to it, that comes first
    thankRef.current = window.setTimeout(() => {
      if (djEngine.speaking || radioStateRef.current?.poll) return;
      thankedRef.current = { at: Date.now(), play };
      djEngine.cue(replyTo(now));
    }, 650);
  };

  // What the radio may say right now: it asks for a vote only while there is one, and for a like only from those who have not said
  const lyricsNowRef = useRef(lyrics);
  lyricsNowRef.current = lyrics;
  useEffect(() => djEngine.setFits(when => {
    const s = radioStateRef.current;
    const hour = new Date().getHours();
    if (when === 'day') return hour >= 6 && hour < 18;
    if (when === 'night') return hour >= 19 || hour < 5;
    if (!s) return false;
    if (when === 'sing') return lyricsNowRef.current.length > 0;
    if (when === 'likes') return (s.reactions?.likes ?? 0) > 2;
    // Nobody knows how they like a song that has only just started
    if (when === 'react') return Boolean(s.reactions && !s.reactions.mine && !s.poll) && (serverNow() - s.startedAt) / 1000 > heardEnough(lyricsNowRef.current, s.currentTrack?.title ?? '', s.duration);
    const open = !s.chosenNext && !s.poll && s.songCandidates.length > 1;
    return open && (when === 'hope' || (!s.mySongVote && (when !== 'three' || s.songCandidates.length === 3)));
  }), []);

  // Only those who listen have a say
  useEffect(() => { socketRef.current?.emit('tuned', isTunedIn); }, [isTunedIn, serverUrl]);
  // The song that leads the joint choice is loaded ahead, so the change can come in time
  const poll = isTunedIn ? radioState?.poll : null;
  const leading = poll && !poll.result
    ? poll.options.reduce((a, b) => ((poll.counts[b.id] || 0) > (poll.counts[a.id] || 0) ? b : a)).track
    : null;
  const leadingUrl = leading ? streamUrl(serverUrl, leading) : '';
  useEffect(() => { if (leadingUrl) djEngine.preload(leadingUrl); }, [leadingUrl]);

  useEffect(() => {
    djEngine.setVolume(muted ? 0 : volume);
  }, [volume, muted]);

  /** Where the song is right now, as it can be heard: the sound leaves the speakers a moment after the player reads it. */
  const latencyRef = useRef<number>(0);
  const readPosition = useCallback((): SongClock => {
    const el = activeDeckRef.current === 'A' ? deckARef.current : deckBRef.current;
    const state = radioStateRef.current;
    if (isTunedInRef.current && el) {
      // The browser's own estimate jumps about, so it is evened out
      const latency = djEngine.getOutputLatency();
      latencyRef.current += (latency - latencyRef.current) * (latencyRef.current === 0 ? 1 : 0.02);
      const runs = el.readyState >= 2 && !el.paused && !el.seeking;
      // Until the sound has arrived where the broadcast is, the page goes on by the radio's own time
      const live = state ? (serverNow() - state.startedAt) / 1000 : null;
      if (state && live !== null && !waitingForSwapRef.current && (!runs || !soundingRef.current || Math.abs(el.currentTime - live) > 1.5)) {
        return { time: Math.max(0, Math.min(state.duration, live)), rate: 1 };
      }
      return { time: Math.max(0, el.currentTime - latencyRef.current), rate: runs ? el.playbackRate || 1 : 0 };
    }
    if (!state) return { time: 0, rate: 0 };
    return { time: Math.max(0, Math.min(state.duration, (serverNow() - state.startedAt) / 1000)), rate: 1 };
  }, []);
  const readLyricClock = useCallback((): SongClock => {
    const clock = readPosition();
    return { ...clock, time: clock.time - lyricOffsetRef.current };
  }, [readPosition]);

  useEffect(() => {
    if (!isTunedIn) { setSounding(false); return; }
    const since = performance.now();
    const timer = window.setInterval(() => {
      const el = getActiveDeckEl();
      const state = radioStateRef.current;
      if (!el || !state || el.paused || el.seeking || el.readyState < 3) return;
      // Settled where the broadcast is; on a poor connection a little further off has to do
      if (Math.abs(el.currentTime - (serverNow() - state.startedAt) / 1000) > (performance.now() - since < 5000 ? 0.4 : 1.4)) return;
      window.clearInterval(timer);
      setSounding(true);
    }, 80);
    return () => window.clearInterval(timer);
  }, [isTunedIn]);
  const power: Power = !isTunedIn ? 'off' : sounding ? 'on' : 'tuning';

  // The spoken lines have a volume of their own
  const [voice, setVoice] = useState<{ on: boolean; level: number }>(() => {
    try { const v = JSON.parse(localStorage.getItem('magixly-fm-voice') || 'null'); if (v && typeof v.level === 'number') return { on: v.on !== false, level: Math.max(0.05, Math.min(1, v.level)) }; } catch { /* ignore */ }
    return { on: true, level: 0.75 };
  });
  useEffect(() => {
    djEngine.setVoice(voice.on ? voice.level : 0);
    try { localStorage.setItem('magixly-fm-voice', JSON.stringify(voice)); } catch { /* ignore */ }
  }, [voice]);
  const closeSettings = () => {
    setClosing(true);
    window.setTimeout(() => { setShowSettings(false); setClosing(false); }, 230);
  };

  const handleTuneInToggle = () => {
    if (!radioState?.currentTrack) return;
    if (isTunedIn) {
      deckARef.current?.pause();
      deckBRef.current?.pause();
      djEngine.stopSweeper();
      djEngine.cancelMix();
      waitingForSwapRef.current = false;
      if (heldStateRef.current) showState(heldStateRef.current);
      setIsTunedIn(false);
    } else {
      tuneToLive(radioState.currentTrack);
      if (radioState.nextTrack) djEngine.preload(streamUrl(serverUrl, radioState.nextTrack));
      setIsTunedIn(true);
    }
  };

  // The phone knows this is music: cover and name on the locked screen, and it does not put the page to sleep
  const toggleRef = useRef(handleTuneInToggle);
  toggleRef.current = handleTuneInToggle;
  const onAir = radioState?.currentTrack;
  useEffect(() => {
    const session = navigator.mediaSession;
    if (!session || typeof MediaMetadata === 'undefined') return;
    session.playbackState = isTunedIn ? 'playing' : 'paused';
    if (!isTunedIn || !onAir) return;
    session.metadata = new MediaMetadata({ title: onAir.title, artist: onAir.artist, album: 'Magixly FM', artwork: onAir.coverUrl ? [{ src: onAir.coverUrl, sizes: '500x500' }] : [] });
    const set = (action: MediaSessionAction, run: (() => void) | null) => { try { session.setActionHandler(action, run); } catch { /* not known here */ } };
    set('play', () => { if (!isTunedInRef.current) toggleRef.current(); else djEngine.resume(); });
    set('pause', () => { if (isTunedInRef.current) toggleRef.current(); });
    // Live radio: no jumping about in the song
    for (const a of ['seekbackward', 'seekforward', 'seekto', 'previoustrack', 'nexttrack'] as MediaSessionAction[]) set(a, null);
  }, [isTunedIn, onAir?.id, onAir?.title]); // eslint-disable-line react-hooks/exhaustive-deps

  // Other lyrics are first shown only here; everybody gets them when the others agree (LyricsHelp.tsx)
  const callLyrics = (event: 'try' | 'propose', what: object = {}) => new Promise<LyricsAnswer>(done => {
    const socket = socketRef.current;
    if (!socket?.connected) { done({ state: 'later' }); return; }
    // The radio may have to ask all the databases again
    socket.timeout(60000).emit(`lyrics:${event}`, { id: radioStateRef.current?.currentTrack?.id, ...what }, (err: Error | null, answer?: LyricsAnswer) => done(err || !answer ? { state: 'later' } : answer));
  });
  /** Shows other lyrics on this page only: given ones, those proposed to everybody, or (null) the usual ones again. */
  const lookAtLyrics = async (what: LyricLine[] | string | null) => {
    const play = currentTrackIdRef.current;
    let lines = Array.isArray(what) ? what : null;
    if (typeof what === 'string') {
      try {
        const data = await (await fetch(`${serverUrl}/api/lyrics?id=${radioStateRef.current?.currentTrack?.id}&proposal=${encodeURIComponent(what)}`)).json();
        if (data.success) lines = data.lines;
      } catch { /* ignore */ }
      if (!lines) return;
    }
    if (currentTrackIdRef.current !== play) return;
    setTrial(lines && play ? { play, lines } : null);
  };

  /** Lets people hear what they have just set. */
  const tryVoice = () => { if (isTunedIn && !djEngine.speaking) window.setTimeout(() => djEngine.cue('thanks'), 60); };
  const votedRef = useRef(0);
  const answerLast = (kind: Kind) => {
    if (!last || last.answer) return;
    socketRef.current?.emit('react:last', { id: last.track.id, kind });
    setLast({ ...last, answer: kind });
    djEngine.cue(kind);
    window.setTimeout(() => { if (!djEngine.speaking) djEngine.cue(kind === 'like' ? 'thanks' : 'noted'); }, 500);
    window.clearTimeout(lastRef.current);
    lastRef.current = window.setTimeout(() => setLast(null), 2600);
  };
  const handleVoteSong = (trackId: string) => {
    const mine = radioStateRef.current?.mySongVote;
    socketRef.current?.emit('vote:song', trackId);
    if (!isTunedIn) return;
    djEngine.cue('pick');
    if (mine === trackId || djEngine.speaking || Date.now() - votedRef.current < 7000) return;
    votedRef.current = Date.now();
    const reply = replyToVote(trackId, mine);
    const coming = mixRoundRef.current > (radioStateRef.current?.roundId ?? 0);
    window.setTimeout(() => { if (!djEngine.speaking && !coming) djEngine.cue(reply); }, 330);
  };
  const handleSaveServer = () => {
    const clean = serverInput.trim().replace(/\/$/, '');
    if (!clean) return;
    localStorage.setItem('magixly-fm-server', clean);
    setServerUrl(clean);
    closeSettings();
  };

  const totalSongVotes = Object.values(radioState?.songVoteCounts || {}).reduce((a, b) => a + b, 0);
  const current = radioState?.currentTrack;

  const tried = trial && current && trial.play === playOf(current) ? trial.lines : null;

  const lang = useLang();
  useEffect(() => { document.title = `Magixly FM, ${t('Živé rádio')}`; }, [lang]);
  const listeners = radioState?.listeners ?? 0;
  const listenersText = tn('{n} posluchač|{n} posluchači|{n} posluchačů', listeners);
  // The old cover stays underneath while the new one fades in
  const [covers, setCovers] = useState<{ id: string; url: string }[]>([]);
  const coverId = current?.id;
  const coverUrl = current?.coverUrl;
  useEffect(() => {
    if (!coverId || !coverUrl) return;
    setCovers(c => [...c.filter(x => x.id !== coverId).slice(-1), { id: coverId, url: coverUrl }]);
    const timer = setTimeout(() => setCovers(c => c.slice(-1)), 2500);
    return () => clearTimeout(timer);
  }, [coverId, coverUrl]);
  const tint = useCoverTint(current?.coverUrl, serverUrl);
  const candidates = useDeparting(radioState?.songCandidates || []);
  const shownVolume = muted ? 0 : volume;

  return (
    <div className="fm" data-power={power} data-poll={poll ? '' : undefined} style={{ '--hue': tint.hue, '--strength': tint.strength } as React.CSSProperties}>
      <div className="fm-bg" aria-hidden="true">
        {covers.map(c => <Cover key={c.id} url={largeCover(c.url)} serverUrl={serverUrl} />)}
      </div>
      <audio ref={deckARef} crossOrigin="anonymous" preload="auto" />
      <audio ref={deckBRef} crossOrigin="anonymous" preload="auto" />

      <header className="fm-head">
        <div className="fm-logo">Magixly FM</div>
        <div className="fm-status" role="status" data-live={connected}>
          {connected ? t('Živě, {x}', { x: listenersText }) : t('Server neodpovídá, zkontroluj adresu v nastavení')}
        </div>
        <div className="fm-tools">
          <LyricsHelp
            songId={current ? playOf(current) : ''}
            shown={isTunedIn && connected && (radioState?.lyricsHelp ?? 0) >= 2 && lyrics.length > 0 && !lyricsLoading}
            now={serverNow}
            news={lyricsNewsRef}
            onCall={callLyrics}
            onVote={(key, yes) => socketRef.current?.emit('lyrics:vote', { key, yes })}
            onLook={lookAtLyrics}
            onSound={kind => djEngine.cue(kind)}
          />
          <button
            type="button"
            className="fm-headbtn"
            onClick={() => { setServerInput(serverUrl); setShowSettings(true); }}
          >
            <Settings2 size={18} aria-hidden />{t('Nastavení')}
          </button>
        </div>
      </header>

      <section className="fm-lyrics" aria-label={t('Text písničky')}>
        <Lyrics songId={current ? `${playOf(current)}-${lyricsTurn}${tried ? `-${tried.length}-${tried[0]?.start}` : ''}` : ''} lines={tried || lyrics} synced={Boolean(tried) || lyricsSynced} loading={lyricsLoading} source={lyricsSource} readClock={readLyricClock} />
      </section>

      <section className="fm-vote">
        <Swap as="h2" text={radioState?.chosenNext ? t('Jako další hraje') : t('Co má hrát dál?')} />
        <Folded open={last !== null}>
          {last && <div className="fm-last" data-answer={last.answer ?? undefined}>
            <Cover url={last.track.coverUrl} serverUrl={serverUrl} />
            <span role="status"><b>{last.answer ? t('Díky, zapamatujeme si to') : t('Jak se ti líbila minulá?')}</b><span>{last.track.artist}, {last.track.title}</span></span>
            {(['like', 'dislike'] as const).map(k => <button key={k} type="button" data-kind={k} aria-pressed={last.answer === k} disabled={last.answer !== null} aria-label={k === 'like' ? t('Líbila') : t('Nelíbila')} onClick={() => answerLast(k)}>{k === 'like' ? <ThumbsUp size={20} /> : <ThumbsDown size={20} />}</button>)}
          </div>}
        </Folded>
        <div className="fm-late" data-open={late !== null} role="status"><div>
          {late && <p key={late.n}><svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><circle cx="12" cy="12" r="10" pathLength="1" /><path d="M12 6.5V12l3.6 2.2" pathLength="1" /></svg><span><b>{t('Hlas si schováme')}</b>{t('Další písnička už je na cestě. Tvoji pustíme, až se bude hodit.')}</span></p>}
        </div></div>
        {radioState?.chosenNext ? (
          <div className="fm-song fm-chosen" key={playOf(radioState.chosenNext)}>
            <Cover url={radioState.chosenNext.coverUrl} serverUrl={serverUrl} />
            <span>
              <b>{radioState.chosenNext.title}</b>
              <span>{radioState.chosenNext.artist}</span>
            </span>
            <p>{t('Skladba je z fronty, a ta má přednost před hlasováním. Další výběr bude zase na vás.')}</p>
          </div>
        ) : <Glide><ul>
          {candidates.map(({ item: cand, leaving }) => {
            const votes = radioState?.songVoteCounts[cand.id] || 0;
            const share = totalSongVotes > 0 ? votes / totalSongVotes : 0;
            const isMine = radioState?.mySongVote === cand.id;
            return (
              <li key={cand.id} className={leaving ? 'leaving' : undefined} data-kept={late?.id === cand.id || undefined}>
                <button
                  type="button"
                  className="fm-song"
                  disabled={leaving}
                  aria-pressed={isMine}
                  onClick={() => handleVoteSong(cand.id)}
                  style={{ '--share': share } as React.CSSProperties}
                >
                  <Cover url={cand.coverUrl} serverUrl={serverUrl} />
                  <span>
                    <b>{cand.title}</b>
                    <span>{cand.artist}{cand.wish ? `, ${t('tu jste chtěli dřív')}` : ''}</span>
                  </span>
                  <em>
                    <Roll n={votes} />
                    <Mark on={isMine} />
                  </em>
                </button>
              </li>
            );
          })}
        </ul></Glide>}
      </section>

      <ChangePoll poll={poll} voted={radioState?.mySongVote} song={current ? `${current.artist}, ${current.title}` : ''} now={serverNow} onChoose={id => { djEngine.cue('pick'); socketRef.current?.emit('poll:choose', id); }} />
      <Floats items={floats} />

      <section className="fm-player" aria-label={t('Přehrávač')}>
        <Wave songId={current?.id || ''} serverUrl={serverUrl} duration={radioState?.duration || 0} readClock={readPosition} power={power} />
        <div className="fm-controls">
          <button type="button" className="fm-play" onClick={handleTuneInToggle} disabled={!current} aria-label={t(power === 'off' ? 'Naladit rádio' : power === 'tuning' ? 'Ladím' : 'Vypnout')}>
            <i aria-hidden="true">
              <Play size={20} fill="currentColor" strokeWidth={0} />
              <Pause size={20} fill="currentColor" strokeWidth={0} />
            </i>
            <Swap text={t(power === 'off' ? 'Naladit rádio' : power === 'tuning' ? 'Ladím' : 'Vypnout')} />
          </button>
          <Reactions counts={radioState?.reactions} shown={isTunedIn && Boolean(radioState?.reactions)} onReact={react} />
        </div>
        <div className="fm-meta">
          <Swap as="h1" className="fm-title" text={current?.title || t(connected ? 'Chystá se první písnička' : 'Rádio je offline')} />
          <Swap as="p" className="fm-artist" text={current?.artist || '\u00a0'} />
        </div>
        <div className="fm-volume">
          <button type="button" onClick={() => setMuted(m => !m)} aria-pressed={muted} aria-label={t('Ztlumit')}>
            {shownVolume === 0 ? <VolumeX size={20} /> : <Volume2 size={20} />}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={shownVolume}
            onChange={(e) => { setMuted(false); setVolume(parseFloat(e.target.value)); }}
            className="fm-slider"
            style={{ '--fill': `${shownVolume * 100}%` } as React.CSSProperties}
            aria-label={t('Hlasitost')}
          />
        </div>
      </section>

      {showSettings && (
        <div
          className={`fm-overlay${closing ? ' leaving' : ''}`}
          onClick={(e) => { if (e.target === e.currentTarget) closeSettings(); }}
          onKeyDown={(e) => { if (e.key === 'Escape') closeSettings(); }}
        >
          <div className="fm-dialog" role="dialog" aria-modal="true" aria-labelledby="fm-settings-title">
            <h2 id="fm-settings-title">{t('Nastavení')}</h2>

            <h3 id="fm-lang">{t('Jazyk')}</h3>
            <div className="fm-langs" role="group" aria-labelledby="fm-lang" style={{ '--col': LANGS.findIndex(l => l[0] === lang) % 3, '--row': Math.floor(LANGS.findIndex(l => l[0] === lang) / 3) } as React.CSSProperties}>
              {LANGS.map(([id, name]) => <button key={id} type="button" lang={id} aria-pressed={lang === id} onClick={() => { djEngine.cue('pick'); setLang(id); }}>{name}</button>)}
            </div>

            <div className="fm-voice" data-on={voice.on || undefined}>
              <label htmlFor="fm-voice">{t('Hlášky rádia')} <span key={String(voice.on)}>{voice.on ? `${Math.round(voice.level * 100)} %` : t('vypnuté')}</span></label>
              <button type="button" className="fm-switch" role="switch" aria-checked={voice.on} aria-label={t('Hlášky rádia')} onClick={() => setVoice(v => ({ ...v, on: !v.on }))}><i /></button>
              <input
                id="fm-voice" type="range" min={0.05} max={1} step={0.05} value={voice.level} disabled={!voice.on} className="fm-slider"
                style={{ '--fill': `${(voice.level - 0.05) / 0.95 * 100}%` } as React.CSSProperties}
                onChange={e => { const level = parseFloat(e.target.value); setVoice({ on: true, level }); }}
                onPointerUp={tryVoice} onKeyUp={tryVoice}
              />
            </div>
            <p>{t('Jak nahlas rádio mluví. Vypnuté hlášky neuslyšíš, hudba a zvuky zůstanou.')}</p>

            <label htmlFor="fm-offset">
              {t('Posun textu')}
              <span>{lyricOffset > 0 ? '+' : ''}{lyricOffset.toFixed(2).replace('.', lang === 'en' ? '.' : ',')} s</span>
            </label>
            <div className="fm-nudge">
              <button type="button" onClick={() => updateLyricOffset(lyricOffset - 0.1)} aria-label={t('O 0,1 s méně')}><Minus size={18} /></button>
              <input
                id="fm-offset"
                type="range"
                min={-1.5}
                max={1.5}
                step={0.05}
                value={lyricOffset}
                onChange={(e) => updateLyricOffset(parseFloat(e.target.value))}
                className="fm-slider"
                autoFocus
              />
              <button type="button" onClick={() => updateLyricOffset(lyricOffset + 0.1)} aria-label={t('O 0,1 s více')}><Plus size={18} /></button>
            </div>
            <p>{t('Když text předbíhá zvuk, posuň doprava. Když se opožďuje, posuň doleva.')}</p>

            <label htmlFor="fm-server">{t('Adresa serveru')}</label>
            <input
              id="fm-server"
              type="text"
              value={serverInput}
              onChange={(e) => setServerInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleSaveServer(); }}
              placeholder="https://neco.trycloudflare.com"
            />
            <p>{t('Na tomhle počítači http://localhost:3005, pro ostatní odkaz z tunelu.')}</p>

            <div className="fm-actions">
              <a href="#admin" target="_blank" rel="noopener" className="fm-textbtn fm-admin" title={t('Otevře se v nové záložce')}>{t('Správa písniček')}<ExternalLink size={15} aria-hidden /><span className="fm-unseen">, {t('Otevře se v nové záložce')}</span></a>
              <button type="button" className="fm-textbtn" onClick={closeSettings}>{t('Zavřít')}</button>
              <button type="button" className="fm-save" onClick={handleSaveServer}>{t('Uložit adresu')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
