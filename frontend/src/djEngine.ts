import { SWEEPERS, type Sweeper, type SweeperPool, type When } from './sweepers';
import { cuesOf, hasLines, linesOf, onLines } from './lines';
import { every, later, sleep } from './ticker';
import type { MixPlan } from './types';

interface QueuedSweeper {
  sweeper: Sweeper;
  buffer: Promise<AudioBuffer | null>;
}

export type DeckId = 'A' | 'B';

interface Deck {
  el: HTMLAudioElement;
  url: string;          // the song's address, also when it plays from memory
  trim: GainNode;       // evens out the loudness of songs
  low: BiquadFilterNode;
  highpass: BiquadFilterNode;
  lowpass: BiquadFilterNode;
  fader: GainNode;
  echo: GainNode;
  reverb: GainNode;
  ear: AnalyserNode;     // hears what the deck really plays
  lag: number;          // real position minus the one the browser reports
  lags: number[];
  envelope: Envelope | null;
}

/** The real sound of a song, millisecond by millisecond, starting at `from`. */
interface Envelope {
  from: number;
  data: Uint8Array;
}

interface RunningMix {
  token: number;
  from: DeckId;
  to: DeckId;
  plan: MixPlan;
  at: number;           // position in the old song where the new one takes over
  rate: number;         // speed of the new song during the mix
  started: boolean;     // the new song can be heard
  swapped: boolean;
  onSwap: (deck: DeckId) => void;
}

// Spoken lines stand clearly above the music
const VOICE_GAIN = 1; // the lines are made just as loud as the songs. Any more and they would hit the limiter and crackle
const VOICE_DUCK = 0.13;
const CUE_GAIN = 1;
const USUAL = 0.75; // where the listener's own volume of the spoken lines stands at first
const FX_GAIN = 0.5;

const BASS_OUT = -32;   // dB
const upTo = (n: number) => Array.from({ length: n }, (_, i) => i);
const named = (name: string, numbers: number[]) => numbers.map(n => `${name}${n}`);
// What this listener has heard lately, the last one at the end
const HEARD = 'magixly-fm-heard';
let heard: string[] = [];
try { heard = JSON.parse(localStorage.getItem(HEARD) || '[]'); } catch { /* ignore */ }
if (!Array.isArray(heard)) heard = [];
function remember(name: string) {
  heard = [...heard.filter(h => h !== name), name].slice(-2500);
  try { localStorage.setItem(HEARD, JSON.stringify(heard)); } catch { /* ignore */ }
}
/** In a random order, to be taken from the end: first the ones never heard, then those heard the longest ago. */
const freshest = <T,>(list: T[], nameOf: (x: T) => string): T[] =>
  list.map(x => ({ x, at: heard.indexOf(nameOf(x)), r: Math.random() })).sort((a, b) => b.at - a.at || a.r - b.r).map(o => o.x);
const THANKS_MORE = Array.from({ length: 10 }, (_, i) => 100 + i), NOTED_MORE = Array.from({ length: 12 }, (_, i) => 100 + i), VOTE_MORE = Array.from({ length: 8 }, (_, i) => 100 + i);
/** Short sounds for what people press (public/sweepers/ui). */
const CUES = {
  like: ['like1', 'like2', 'like3', 'like4'],
  dislike: ['dislike1', 'dislike2'],
  undo: ['undo1', 'undo2'],
  pick: ['pick1', 'pick2'],
  near: ['near1', 'near2'],
  thanks: [...named('say_thanks', THANKS_MORE), 'say_nice', 'say_loveit', 'say_thanks', 'say_ohyes', ...named('say_thanks', [0, 1, 2, 3, 5, 6, 7, 8, 10, 11, 14, 15, 16, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29])],
  noted: [...named('say_noted', NOTED_MORE), 'say_gotit', 'say_noted', ...named('say_noted', [0, 1, 3, 4, 5, 6, 8, 9, 11, 12, 13, 15, 17, 18, 19, 20, 21])],
  back: named('say_back', [0, 1, 2, 4, 5, 6, 7, 9, 10, 11, 13, 14, 15, 16, 17, 18, 19, 20, 21]),
  voted: [...named('say_vote', VOTE_MORE), ...named('say_vote', [0, 2, 3, 4, 6, 7, 8, 10, 11, 12, 14, 15, 16, 17, 18, 19, 20, 21])],
  back2: named('say_back2_', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17]),
  back3: named('say_back3_', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19]),
  again2: named('say_again2_', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]),
  again3: named('say_again3_', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]),
  // Replies to a vote, by the song and by how the vote stands
  v_first: named('say_v_first_', upTo(11)),
  v_lead: named('say_v_lead_', upTo(12)),
  v_behind: named('say_v_behind_', upTo(12)),
  v_hit: named('say_v_hit_', upTo(13)),
  v_gem: named('say_v_gem_', upTo(13)),
  v_fast: named('say_v_fast_', upTo(11)),
  v_slow: named('say_v_slow_', upTo(11)),
  v_party: named('say_v_party_', upTo(10)),
  v_chill: named('say_v_chill_', upTo(10)),
  v_dance: named('say_v_dance_', upTo(10)),
  v_rock: named('say_v_rock_', upTo(10)),
  v_synth: named('say_v_synth_', upTo(9)),
  v_rap: named('say_v_rap_', upTo(9)),
  v_phonk: named('say_v_phonk_', upTo(9)),
  v_pop: named('say_v_pop_', upTo(9)),
  v_cz: named('say_v_cz_', upTo(9)),
  v_1980: named('say_v_1980_', upTo(10)),
  v_1990: named('say_v_1990_', upTo(10)),
  v_2000: named('say_v_2000_', upTo(9)),
  // Replies to a like (l_) and a dislike (d_) that fit the song: how famous it is, its style, time, mood and pace
  l_top: named('say_l_top_', upTo(18)),
  l_hit: named('say_l_hit_', upTo(16)),
  l_known: named('say_l_known_', upTo(14)),
  l_gem: named('say_l_gem_', upTo(16)),
  l_new: named('say_l_new_', upTo(13)),
  l_pop: named('say_l_pop_', upTo(13)),
  l_dance: named('say_l_dance_', upTo(14)),
  l_synth: named('say_l_synth_', upTo(12)),
  l_rock: named('say_l_rock_', upTo(14)),
  l_rap: named('say_l_rap_', upTo(12)),
  l_phonk: named('say_l_phonk_', upTo(12)),
  l_cz: named('say_l_cz_', upTo(12)),
  l_1980: named('say_l_1980_', upTo(12)),
  l_1990: named('say_l_1990_', upTo(12)),
  l_2000: named('say_l_2000_', upTo(12)),
  l_party: named('say_l_party_', upTo(13)),
  l_chill: named('say_l_chill_', upTo(12)),
  l_sunny: named('say_l_sunny_', upTo(12)),
  l_night: named('say_l_night_', upTo(12)),
  l_fast: named('say_l_fast_', upTo(12)),
  l_slow: named('say_l_slow_', upTo(12)),
  d_top: named('say_d_top_', upTo(12)),
  d_known: named('say_d_known_', upTo(8)),
  d_new: named('say_d_new_', upTo(10)),
  d_pop: named('say_d_pop_', upTo(8)),
  d_dance: named('say_d_dance_', upTo(8)),
  d_synth: named('say_d_synth_', upTo(7)),
  d_rock: named('say_d_rock_', upTo(8)),
  d_rap: named('say_d_rap_', upTo(7)),
  d_phonk: named('say_d_phonk_', upTo(7)),
  d_cz: named('say_d_cz_', upTo(7)),
  d_1980: named('say_d_1980_', upTo(7)),
  d_1990: named('say_d_1990_', upTo(7)),
  d_2000: named('say_d_2000_', upTo(7)),
  d_party: named('say_d_party_', upTo(8)),
  d_chill: named('say_d_chill_', upTo(7)),
  d_sunny: named('say_d_sunny_', upTo(6)),
  d_night: named('say_d_night_', upTo(6)),
  v_top: named('say_v_top_', upTo(7)),
  v_known: named('say_v_known_', upTo(6)),
  v_new: named('say_v_new_', upTo(6)),
  v_sunny: named('say_v_sunny_', upTo(5)),
  v_night: named('say_v_night_', upTo(5)),
  // Without number 4: it says the same as number 0
  d_hit: named('say_d_hit_', upTo(16).filter(n => n !== 4)),
  d_gem: named('say_d_gem_', upTo(14)),
  d_fast: named('say_d_fast_', upTo(13)),
  d_slow: named('say_d_slow_', upTo(13)),
  late: named('say_late_', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13])
};
export type Cue = keyof typeof CUES;
/** Whether there is such a reply in the listener's language. */
export const isCue = (name: string): name is Cue => name in CUES && hasLines(name);
const SILENT: Cue[] = ['like', 'dislike', 'undo', 'pick', 'near'];
const isSpoken = (kind: Cue) => !SILENT.includes(kind);

/** The spoken lines for a change the listeners chose: which decade or style it is, if they said so. */
const poolOf = (plan: MixPlan): SweeperPool | undefined => (plan.asked ? 'next' : [plan.topic, plan.change, plan.voted].find((p): p is SweeperPool => Boolean(p && p in SWEEPERS)));

/** Lines about the song that is coming, by what the radio knows about it. */
const songPools = (about: string[] = []): SweeperPool[] => {
  const hour = new Date().getHours(), dark = hour >= 20 || hour < 5;
  return about.filter(a => (a === 'night' ? dark : a === 'sunny' ? !dark : true)).map(a => `to:${a}`).filter((p): p is SweeperPool => p in SWEEPERS && hasLines(p));
};
/** What is said when the listeners changed the song or voted for it; where only "you voted" would fit, half the time it is about the song itself. */
const spokenPool = (plan: MixPlan): SweeperPool | undefined => {
  const pool = poolOf(plan);
  if (!pool || !['won', 'same', 'new'].includes(pool)) return pool;
  const own = songPools(plan.about), chance = ((plan.pick ?? 0) * 7.31) % 1;
  return own.length && chance > 0.5 ? pickFrom(own, (chance - 0.5) * 2) : pool;
};

const pickFrom = <T,>(list: T[], pick: number): T => list[Math.min(list.length - 1, Math.floor(pick * list.length))];
const OPEN = 20000;
const CLOSED = 20;

// Phones: a slower processor and a connection that comes and goes
const PHONE = window.matchMedia?.('(pointer: coarse)').matches ?? false;
const KEEP_SONGS = 3;   // whole songs held in memory, about 4 MB each
const NEAR = 0.35;      // right after tuning in: further than this (seconds) from the live broadcast means a jump
const FAR = 0.9;        // later a different speed makes up for this much, because a jump can be heard

const curve = (fn: (x: number) => number) => Float32Array.from({ length: 65 }, (_, i) => fn(i / 64));
const FADE_IN = curve(x => Math.sin(x * Math.PI / 2));
const FADE_OUT = curve(x => Math.cos(x * Math.PI / 2));

/**
 * Magixly FM two-deck DJ mixer.
 * The server knows the tempo, bars and keys of both songs and sends a plan (backend/mix.cjs).
 * The mixer starts the new song silently, lines its beat up with the old one, and only then opens the fader;
 * the bass changes over exactly on the first beat of a bar.
 */
export class MagixlyDjEngine {
  private ctx: AudioContext | null = null;
  private decks: Record<DeckId, Deck> | null = null;
  private live: DeckId = 'A';
  private running: RunningMix | null = null;
  private mixToken = 0;
  private glideTimer = 0;
  private upNext = '';
  private songs = new Map<string, string>();   // address -> the whole song in memory
  private fetching: { url: string; done: Promise<void>; stop: AbortController } | null = null;
  private live0: ((url: string) => number | null) | null = null;
  private drifts: number[] = [];
  private tunedAt = -Infinity;
  private jumpedAt = 0;
  private jumps = 0;
  private seekCost = 0.15;
  private jumping = false;
  private correcting = false;
  private echoDelay: DelayNode | null = null;
  private duckGain: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private pcmBuf: Float32Array<ArrayBuffer> | null = null;
  private masterVolume = 0.88;
  private sweeperBags: Partial<Record<SweeperPool, Sweeper[]>> = {};
  private sweeperQueue: Partial<Record<SweeperPool, QueuedSweeper>> = {};
  private activeSweeper: { source: AudioBufferSourceNode; gain: GainNode } | null = null;
  private sweeperToken = 0;
  private transitionCount = 0;
  private voice = USUAL;  // 0 = nobody speaks

  public init(deckA: HTMLAudioElement, deckB: HTMLAudioElement) {
    if (this.ctx) return;
    // Another language: what was drawn or loaded so far is in the old one. Effects without a voice stay.
    onLines(() => {
      this.sweeperBags = { fx: this.sweeperBags.fx };
      this.sweeperQueue = { fx: this.sweeperQueue.fx };
      this.cueBags = {};
    });
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    // Larger buffers: the shortest ones crackle whenever the computer is busy with something else for a moment
    const ctx = new AudioCtx({ latencyHint: PHONE ? 0.2 : 'playback' });
    this.ctx = ctx;

    // decks + effects -> duck (lowered under speech) -> limiter -> volume -> speakers
    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.masterVolume;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 512;
    this.pcmBuf = new Float32Array(this.analyser.fftSize);
    this.masterGain.connect(this.analyser);
    this.analyser.connect(ctx.destination);

    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -2;
    this.limiter.knee.value = 0;
    this.limiter.ratio.value = 20;
    this.limiter.attack.value = 0.002;
    this.limiter.release.value = 0.12;
    // The browser's limiter adds about 1 dB on its own, which would clip at full volume
    const ceiling = ctx.createGain();
    ceiling.gain.value = 0.89;
    this.limiter.connect(ceiling).connect(this.masterGain);

    this.duckGain = ctx.createGain();
    this.duckGain.connect(this.limiter);

    // Echo in time with the music, thinner with every repeat
    const echoIn = ctx.createGain();
    this.echoDelay = ctx.createDelay(2.5);
    this.echoDelay.delayTime.value = 0.375;
    const echoHigh = ctx.createBiquadFilter();
    echoHigh.type = 'highpass';
    echoHigh.frequency.value = 320;
    const echoLow = ctx.createBiquadFilter();
    echoLow.type = 'lowpass';
    echoLow.frequency.value = 4200;
    const echoBack = ctx.createGain();
    echoBack.gain.value = 0.55;
    const echoOut = ctx.createGain();
    echoOut.gain.value = 0.7;
    echoIn.connect(this.echoDelay);
    this.echoDelay.connect(echoHigh).connect(echoLow).connect(echoBack).connect(this.echoDelay);
    echoLow.connect(echoOut).connect(this.duckGain);

    // Large room
    const room = ctx.createConvolver();
    const impulse = ctx.createBuffer(2, Math.round(ctx.sampleRate * (PHONE ? 1.6 : 3)), ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      let smooth = 0;
      for (let i = 0; i < data.length; i++) {
        const t = i / data.length;
        smooth += (Math.random() * 2 - 1 - smooth) * (0.75 - 0.6 * t); // darker towards the end
        data[i] = smooth * Math.pow(1 - t, 3.2);
      }
    }
    room.buffer = impulse;
    const roomHigh = ctx.createBiquadFilter();
    roomHigh.type = 'highpass';
    roomHigh.frequency.value = 220;
    const roomOut = ctx.createGain();
    roomOut.gain.value = 0.8;
    roomHigh.connect(room).connect(roomOut).connect(this.duckGain);

    const makeDeck = (el: HTMLAudioElement, open: boolean): Deck => {
      const filter = (type: BiquadFilterType, frequency: number) => {
        const f = ctx.createBiquadFilter();
        f.type = type;
        f.frequency.value = frequency;
        return f;
      };
      const deck: Deck = {
        el,
        url: '',
        trim: ctx.createGain(),
        low: filter('lowshelf', 220),
        highpass: filter('highpass', CLOSED),
        lowpass: filter('lowpass', OPEN),
        fader: ctx.createGain(),
        echo: ctx.createGain(),
        reverb: ctx.createGain(),
        ear: ctx.createAnalyser(),
        lag: 0,
        lags: [],
        envelope: null
      };
      deck.ear.fftSize = 32768;
      deck.fader.gain.value = open ? 1 : 0;
      deck.echo.gain.value = 0;
      deck.reverb.gain.value = 0;
      const source = ctx.createMediaElementSource(el);
      source.connect(filter('highpass', 1800)).connect(filter('lowpass', 5000)).connect(deck.ear);
      source.connect(deck.trim).connect(deck.low).connect(deck.highpass).connect(deck.lowpass).connect(deck.fader).connect(this.duckGain!);
      deck.lowpass.connect(deck.echo).connect(echoIn);
      deck.lowpass.connect(deck.reverb).connect(roomHigh);
      return deck;
    };
    this.decks = { A: makeDeck(deckA, true), B: makeDeck(deckB, false) };

    every(500, () => this.keepLive());
    // A phone call or a locked screen can stop the sound system
    document.addEventListener('visibilitychange', () => { if (!document.hidden && !this.decks![this.live].el.paused) this.resume(); });

    this.queueSweeper('station');
    this.queueSweeper('fx');
    this.queueSweeper('transition');
    this.queueSweeper('whisper');
    // The spoken ones are many: only the one that comes next is ready
    for (const kind of Object.keys(CUES) as Cue[]) if (!isSpoken(kind)) CUES[kind].forEach(name => void this.loadCue(name));
  }

  public resume() {
    if (this.ctx && this.ctx.state !== 'running' && this.ctx.state !== 'closed') {
      this.ctx.resume().catch(() => {});
    }
  }

  public setVolume(v: number) {
    this.masterVolume = Math.max(0, Math.min(1, v));
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.03);
    }
  }

  public getSignalLevel(): number {
    if (!this.analyser || !this.pcmBuf) return 0;
    try {
      this.analyser.getFloatTimeDomainData(this.pcmBuf);
      let sum = 0;
      for (let i = 0; i < this.pcmBuf.length; i++) {
        const s = this.pcmBuf[i];
        sum += s * s;
      }
      return Math.sqrt(sum / this.pcmBuf.length);
    } catch {
      return 0;
    }
  }

  private async loadEnvelope(deck: Deck, from: number, length: number) {
    deck.envelope = null;
    const start = Math.max(0, from);
    try {
      const res = await fetch(deck.url.replace('/stream?', '/envelope?') + `&from=${start.toFixed(3)}&length=${length.toFixed(1)}`);
      if (res.ok) deck.envelope = { from: start, data: new Uint8Array(await res.arrayBuffer()) };
    } catch { /* the browser's own clock has to do */ }
  }

  /** Finds the last moments of a deck's sound in the song itself and corrects the deck's position. */
  private listen(deck: Deck): boolean {
    const env = deck.envelope;
    if (!env || !this.ctx) return false;
    const rate = deck.el.playbackRate || 1;
    const position = deck.el.currentTime;
    const samples = new Float32Array(deck.ear.fftSize);
    deck.ear.getFloatTimeDomainData(samples);
    const perMs = this.ctx.sampleRate / 1000 / rate; // samples per millisecond of the song
    const count = Math.min(600, Math.floor(samples.length / perMs) - 1);
    const heard = new Float32Array(count);
    let mean = 0;
    for (let i = 0; i < count; i++) {
      const a = Math.floor(samples.length - (count - i) * perMs);
      const b = Math.floor(samples.length - (count - i - 1) * perMs);
      let sum = 0;
      for (let k = a; k < b; k++) sum += Math.abs(samples[k]);
      heard[i] = Math.sqrt(sum / Math.max(1, b - a));
      mean += heard[i] / count;
    }
    if (mean < 0.004) return false;
    const first = Math.round((position - env.from) * 1000) - count;
    let best = 0;
    let shift = 0;
    for (let d = -140; d <= 140; d++) {
      const o = first + d;
      if (o < 0 || o + count > env.data.length) continue;
      let m = 0;
      for (let i = 0; i < count; i++) m += env.data[o + i];
      m /= count;
      let xy = 0, xx = 0, yy = 0;
      for (let i = 0; i < count; i++) {
        const x = heard[i] - mean, y = env.data[o + i] - m;
        xy += x * y; xx += x * x; yy += y * y;
      }
      const r = xy / Math.sqrt(xx * yy + 1e-9);
      if (r > best) { best = r; shift = d; }
    }
    if (best < 0.5) return false;
    // Time-stretching makes single readings jump by a few milliseconds
    deck.lags.push(shift / 1000);
    if (deck.lags.length > 9) deck.lags.shift();
    deck.lag = [...deck.lags].sort((a, b) => a - b)[deck.lags.length >> 1];
    return true;
  }

  /** Puts every control of a deck back; the fader moves without a click. */
  private resetDeck(deck: Deck, fader: 0 | 1) {
    const now = this.ctx!.currentTime;
    const set = (p: AudioParam, v: number, time = 0.015) => {
      p.cancelScheduledValues(now);
      p.setTargetAtTime(v, now, time);
    };
    set(deck.fader.gain, fader);
    set(deck.echo.gain, 0);
    set(deck.reverb.gain, 0);
    // With the fader closed nobody hears the filters jump
    const after = now + (fader ? 0 : 0.09);
    for (const [p, v] of [[deck.low.gain, 0], [deck.highpass.frequency, CLOSED], [deck.lowpass.frequency, OPEN]] as [AudioParam, number][]) {
      p.cancelScheduledValues(now);
      p.setTargetAtTime(v, after, 0.01);
    }
  }

  /** Starts one deck alone (tuning in). */
  public setActiveDeckInstant(id: DeckId, gain = 1) {
    if (!this.decks || !this.ctx) return;
    this.cancelMix();
    this.live = id;
    this.decks[id].el.playbackRate = 1;
    this.decks[id].trim.gain.setValueAtTime(gain, this.ctx.currentTime);
    this.resetDeck(this.decks[id], 1);
    this.resetDeck(this.decks[id === 'A' ? 'B' : 'A'], 0);
  }

  /** Where the broadcast is right now in the song at a given address, or null when that is not known. */
  public followLive(position: (url: string) => number | null) {
    this.live0 = position;
  }

  /** Puts a song on a deck, from memory when it is there. */
  private put(deck: Deck, url: string) {
    const src = this.songs.get(url) ?? url;
    if (deck.url === url && (deck.el.src === src || deck.el.readyState >= 3)) return;
    deck.url = url;
    deck.el.preload = 'auto';
    deck.el.src = src;
    deck.el.load();
  }

  /** Tunes in: starts the song on air and joins it where the broadcast is. */
  public tune(id: DeckId, url: string, gain: number) {
    if (!this.decks) return;
    const deck = this.decks[id];
    this.decks[id === 'A' ? 'B' : 'A'].el.pause();
    this.setActiveDeckInstant(id, gain);
    this.put(deck, url);
    this.restartDrift();
    this.tunedAt = performance.now();
    const join = () => {
      const at = this.live0?.(url);
      if (deck.url === url && at && at > 1) deck.el.currentTime = Math.min(at + this.seekCost, Math.max(0, (deck.el.duration || Infinity) - 0.5));
    };
    if (deck.el.readyState >= 1) join(); else deck.el.addEventListener('loadedmetadata', join, { once: true });
    deck.el.play().catch(() => {});
  }

  private restartDrift() {
    this.drifts = [];
    this.jumps = 0;
    this.jumpedAt = 0;
    this.correcting = false;
  }

  /**
   * Keeps every listener at the same moment of the song. Loading takes a phone a second or more and a weak signal
   * adds pauses; without this it would stay behind for good. Small differences are made up by playing about 1 %
   * faster or slower, which nobody hears, larger ones by a short jump.
   */
  private keepLive() {
    if (!this.decks || !this.ctx || this.running || this.jumping) return;
    const deck = this.decks[this.live];
    const { el } = deck;
    if (el.paused || el.ended) return;
    if (el.seeking || el.readyState < 3) {
      this.drifts = [];
      this.rescue(deck);
      return;
    }
    const target = this.live0?.(deck.url);
    if (target == null || target < 0.5 || target > (el.duration || Infinity) - 3) return;
    this.drifts.push(el.currentTime - this.getOutputLatency() - target);
    if (this.drifts.length < 3) return;
    if (this.drifts.length > 5) this.drifts.shift();
    const off = [...this.drifts].sort((a, b) => a - b)[this.drifts.length >> 1];

    if (Math.abs(off) > (performance.now() - this.tunedAt < 12000 ? NEAR : FAR)) {
      // The first jumps come right after tuning in; later ones are kept apart
      if (performance.now() - this.jumpedAt < (this.jumps < 3 ? 1500 : 10000)) return;
      if (this.jumpedAt && performance.now() - this.jumpedAt < 4000) this.seekCost = Math.max(0, Math.min(1.5, this.seekCost - off));
      const to = el.currentTime - off + this.seekCost;
      for (let i = 0; i < el.buffered.length; i++) {
        if (el.buffered.start(i) <= to && el.buffered.end(i) > to + 1) { void this.jump(deck, off); break; }
      }
      return;
    }
    // The new song is still returning to its own tempo
    if (this.glideTimer) return;
    if (Math.abs(off) < (this.correcting ? 0.015 : 0.05)) {
      if (el.playbackRate !== 1) el.playbackRate = 1;
      this.correcting = false;
      return;
    }
    this.correcting = true;
    const rate = 1 - Math.sign(off) * Math.max(0.003, Math.min(Math.abs(off) > NEAR ? 0.012 : 0.008, Math.abs(off) / 15));
    if (Math.sign(rate - 1) !== Math.sign(el.playbackRate - 1) || Math.abs(rate - el.playbackRate) > 0.002) {
      el.preservesPitch = false;
      el.playbackRate = rate;
    }
  }

  private async jump(deck: Deck, off: number) {
    this.jumping = true;
    this.jumps++;
    this.stopGlide();
    const { gain } = deck.fader;
    const token = this.mixToken;
    gain.setTargetAtTime(0, this.ctx!.currentTime, 0.02);
    await sleep(90);
    if (token === this.mixToken && !this.running) {
      const { el } = deck;
      const landed = new Promise<void>(r => el.addEventListener('seeked', () => r(), { once: true }));
      el.playbackRate = 1;
      el.currentTime = Math.max(0, el.currentTime - off + this.seekCost);
      await Promise.race([landed, sleep(2000)]);
    }
    if (token === this.mixToken && !this.running) gain.setTargetAtTime(1, this.ctx!.currentTime, 0.03);
    this.jumpedAt = performance.now();
    this.drifts = [];
    this.correcting = false;
    this.jumping = false;
  }

  /** The connection stopped in the middle of a song that has meanwhile arrived whole: go on from memory. */
  private rescue(deck: Deck) {
    const whole = this.songs.get(deck.url);
    if (!whole || deck.el.src === whole) return;
    this.tune(this.live, deck.url, deck.trim.gain.value);
  }

  /**
   * Fetches the likely next song whole and puts it on the free deck. A song in memory can't be interrupted
   * by a weak signal, and the change can start at once.
   */
  /** A locked phone may not let a second deck start. Then the one that already plays takes the new song over. */
  private async refused(mix: RunningMix, url: string, swapAt: number, skip: boolean, error: unknown) {
    if ((error as DOMException)?.name !== 'NotAllowedError' || mix.token !== this.mixToken) return;
    if (!skip) await sleep(Math.max(0, (swapAt - this.ctx!.currentTime) * 1000 - 60));
    if (mix.token !== this.mixToken) return;
    this.cancelMix();
    mix.onSwap(mix.from);
    this.tune(mix.from, url, mix.plan.trimIn);
  }

  /** The deck that can be heard and what is on it. */
  public onDeck(): { id: DeckId; url: string; mixing: boolean; silent: boolean } {
    return { id: this.live, url: this.decks?.[this.live].url ?? '', mixing: this.running !== null, silent: this.decks?.[this.live].el.paused ?? false };
  }

  public preload(url: string) {
    this.upNext = url;
    if (!this.decks || this.running) return;
    const deck = this.decks[this.live === 'A' ? 'B' : 'A'];
    if (!deck.el.paused) return;
    if (this.songs.has(url)) { this.put(deck, url); return; }
    if (this.fetching?.url === url) return;
    void this.fetchSong(url).then(() => {
      if (this.upNext === url && !this.running && deck.el.paused && this.decks![this.live] !== deck && this.songs.has(url)) this.put(deck, url);
    });
  }

  private fetchSong(url: string): Promise<void> {
    this.fetching?.stop.abort();
    const stop = new AbortController();
    const run = async () => {
      // The song that is playing goes first
      const playing = this.decks![this.live].el;
      const ahead = () => {
        if (playing.paused || playing.src.startsWith('blob:')) return true;
        for (let i = 0; i < playing.buffered.length; i++) {
          if (playing.buffered.start(i) <= playing.currentTime && playing.buffered.end(i) > Math.min(playing.currentTime + 20, (playing.duration || Infinity) - 1)) return true;
        }
        return false;
      };
      for (let i = 0; i < 40 && !ahead(); i++) await sleep(500);
      for (let attempt = 0; attempt < 4 && !stop.signal.aborted; attempt++) {
        try {
          const res = await fetch(url, { signal: stop.signal });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const blob = await res.blob();
          if (stop.signal.aborted) return;
          this.songs.set(url, URL.createObjectURL(blob));
          const used = Object.values(this.decks!).map(d => d.url);
          for (const [key, src] of this.songs) {
            if (this.songs.size <= KEEP_SONGS) break;
            if (key !== url && !used.includes(key)) { URL.revokeObjectURL(src); this.songs.delete(key); }
          }
          return;
        } catch { if (!stop.signal.aborted) await sleep(1500 * (attempt + 1)); }
      }
    };
    const job = { url, stop, done: run().finally(() => { if (this.fetching === job) this.fetching = null; }) };
    this.fetching = job;
    return job.done;
  }

  public cancelMix() {
    this.mixToken++;
    this.running = null;
    this.stopGlide();
    this.restartDrift();
  }

  private stopGlide() {
    window.clearInterval(this.glideTimer);
    this.glideTimer = 0;
  }

  /**
   * Mixes the song at `url` in. Returns the deck it plays on.
   * onSwap is called when the new song takes over.
   */
  public mix(url: string, plan: MixPlan, skip: boolean, onSwap: (deck: DeckId) => void): DeckId {
    if (!this.decks || !this.ctx) return this.live;
    this.resume();

    // Skipped while this very song is already coming in: just finish on the next bar
    const before = this.running;
    if (before && !before.swapped && before.started && this.decks[before.to].url === url) {
      const el = this.decks[before.from].el;
      const at = before.plan.bars.find(b => b > Math.max(el.currentTime + 0.35, plan.at - 0.1));
      if (at !== undefined && at < before.at) {
        const shifted = { ...before.plan, swapIn: before.plan.swapIn - (before.at - at) * before.rate / el.playbackRate };
        const next: RunningMix = { ...before, token: ++this.mixToken, plan: shifted, at, onSwap };
        this.running = next;
        this.automate(next, this.ctx.currentTime + (at - el.currentTime) / el.playbackRate, true);
        void this.follow(next);
      } else {
        before.onSwap = onSwap;
      }
      return before.to;
    }

    this.cancelMix();
    const from = this.live;
    const to: DeckId = from === 'A' ? 'B' : 'A';
    const mix: RunningMix = { token: this.mixToken, from, to, plan, at: plan.at, rate: 1, started: false, swapped: false, onSwap };
    this.running = mix;
    // Its spoken line has to be here in time
    const pool = spokenPool(plan);
    if (pool) this.queueSweeper(pool, pickFrom(this.fitting(pool), plan.pick ?? 0));
    this.aboutNext = undefined;
    if (!pool && this.voice && (this.transitionCount + 1) % 4 === 0) { // its turn to introduce the song
      const own = songPools(plan.about).sort((a, b) => this.poolAt(a) - this.poolAt(b)).slice(0, 2);
      this.aboutNext = own[Math.floor(Math.random() * own.length)];
      if (this.aboutNext) this.queueSweeper(this.aboutNext);
    }
    void this.perform(mix, url, skip);
    return to;
  }

  private async perform(mix: RunningMix, url: string, skip: boolean) {
    const ctx = this.ctx!;
    const out = this.decks![mix.from];
    const inc = this.decks![mix.to];
    let { plan } = mix;
    const alive = () => mix.token === this.mixToken;

    // 1. Load the new song on a closed deck
    this.resetDeck(inc, 0);
    if (!inc.el.paused) await sleep(70);
    if (!alive()) return;
    inc.el.pause();
    // Nearly here as a whole? Wait for it as long as there is time, otherwise play it while it arrives
    if (this.fetching?.url === url && !skip) {
      const spare = plan.at - out.el.currentTime - plan.beats * plan.outBeat - 3.5;
      if (spare > 0) await Promise.race([this.fetching.done, sleep(spare * 1000)]);
      if (!alive()) return;
    }
    if (!this.songs.has(url)) this.fetching?.stop.abort();
    this.put(inc, url);
    const deadline = performance.now() + 15000;
    while (inc.el.readyState < 2 && performance.now() < deadline) {
      await sleep(20);
      if (!alive()) return;
    }
    inc.trim.gain.setValueAtTime(plan.trimIn, ctx.currentTime);

    // Learn what both songs really sound like around the change
    const heardUntil = (skip ? out.el.currentTime : plan.at) + 14;
    out.lag = inc.lag = 0;
    out.lags = [];
    inc.lags = [];
    const overlapLength = plan.beats * plan.outBeat * 1.1;
    const outReady = this.loadEnvelope(out, out.el.currentTime - 2, heardUntil - out.el.currentTime + 2);
    void this.loadEnvelope(inc, plan.swapIn - overlapLength - 3, overlapLength + 16);
    await Promise.race([outReady, sleep(skip ? 180 : 1500)]);
    if (!alive()) return;
    this.listen(out);

    // 2. Choose the moment: a bar line of the old song
    const outRate = out.el.playbackRate || 1;
    const position = out.el.currentTime + out.lag;
    const dead = out.el.paused || out.el.ended;
    const soonest = position + (skip ? 0.75 : 0.5) * outRate;
    if (plan.bars.length === 0 || dead) {
      mix.at = dead ? position : skip ? soonest : Math.max(soonest, plan.at);
    } else if (skip || plan.at < soonest) {
      mix.at = plan.bars.find(b => b >= soonest) ?? soonest;
    } else {
      mix.at = plan.bars.reduce((a, b) => (Math.abs(b - plan.at) < Math.abs(a - plan.at) ? b : a));
    }
    mix.rate = plan.rate * (plan.beats > 0 ? outRate : 1);
    let swapAt = dead ? ctx.currentTime + 0.25 : ctx.currentTime + (mix.at - position) / outRate;

    // After a skip the radio is already in the new song: come in exactly where it is
    if (skip) {
      const landing = await this.land(mix, url, dead);
      if (!alive()) return;
      if (landing) {
        plan = mix.plan;
        swapAt = landing.swapAt;
        this.automate(mix, swapAt, true);
        this.playMixSweeper(plan, swapAt - ctx.currentTime);
        await sleep(Math.max(0, (landing.startAt - ctx.currentTime) * 1000 - 12));
        if (!alive()) return;
        inc.el.play().catch(e => void this.refused(mix, url, swapAt, skip, e));
        mix.started = true;
        void this.follow(mix);
        return;
      }
    }

    // 3. Start it silently a little earlier, so there is time to line the beats up
    const overlap = plan.beats * plan.outBeat / outRate;
    const lead = Math.max(0, Math.min(overlap + 1.2, swapAt - ctx.currentTime - 0.12, (plan.swapIn - 0.01) / mix.rate));
    // Up to 3.5 % (half a semitone) sounds cleaner simply played faster, like vinyl: time-stretching chops the sound
    inc.el.preservesPitch = Math.abs(mix.rate - 1) > 0.035;
    inc.el.playbackRate = mix.rate;
    inc.el.currentTime = Math.max(0, plan.swapIn - lead * mix.rate);
    this.automate(mix, swapAt, skip);
    this.playMixSweeper(plan, swapAt - ctx.currentTime);
    await sleep(Math.max(0, (swapAt - lead - ctx.currentTime) * 1000 - 12));
    if (!alive()) return;
    inc.el.play().catch(e => void this.refused(mix, url, swapAt, skip, e));
    mix.started = true;
    void this.follow(mix);
  }

  /**
   * Gets the new song ready at the place where the broadcast will be in a moment. The old one plays on until the new
   * one is really loaded there, however long that takes, so there is neither silence nor a jump afterwards.
   */
  private async land(mix: RunningMix, url: string, dead: boolean): Promise<{ swapAt: number; startAt: number } | null> {
    const ctx = this.ctx!;
    const out = this.decks![mix.from];
    const { el } = this.decks![mix.to];
    const alive = () => mix.token === this.mixToken;
    const live = () => { const p = this.live0?.(url); return p == null ? null : p + this.getOutputLatency(); };
    // The new time comes right after the order to skip, on a weak signal a little later
    for (let i = 0; i < 150 && live() === null; i++) { await sleep(20); if (!alive()) return null; }
    if (live() === null) return null;

    const outRate = out.el.playbackRate || 1;
    const outNow = () => out.el.currentTime + out.lag;
    let ahead = this.songs.has(url) ? 0.7 : 1.1;
    for (let attempt = 0; attempt < 8; attempt++) {
      // The moment the radio meant, on a bar of the old song, when there is still time for it
      const left = mix.plan.swapIn - live()!;
      const bar = dead ? undefined : mix.plan.bars.find(b => Math.abs((b - outNow()) / outRate - left) < 0.2);
      const planned = attempt === 0 && left > 0.45;
      const inTime = planned && mix.plan.beats > 0 && bar !== undefined;
      const rate = inTime ? mix.plan.rate * outRate : 1;
      const place = planned ? mix.plan.swapIn : live()! + ahead;
      const until = () => (inTime ? (bar! - outNow()) / outRate : place - live()!);
      const lead = Math.max(0, Math.min(0.3, until() - 0.3, place / rate));
      el.preservesPitch = Math.abs(rate - 1) > 0.035;
      el.playbackRate = rate;
      el.currentTime = place - lead * rate;
      while ((el.seeking || el.readyState < 3) && until() - lead > 0.06) { await sleep(15); if (!alive()) return null; }
      if (el.seeking || el.readyState < 3 || until() - lead < 0.03) { ahead = Math.min(6, ahead * 1.7); continue; }
      const swapAt = ctx.currentTime + until();
      mix.at = inTime ? bar! : outNow() + until() * outRate;
      mix.rate = rate;
      if (!inTime) mix.plan = { ...mix.plan, kind: mix.plan.beats > 0 ? 'drop' : mix.plan.kind, beats: 0, rate: 1, swapIn: place, bars: [] };
      return { swapAt, startAt: swapAt - lead };
    }
    return null;
  }

  /** Moves faders, filters and effects. `swapAt` is on the audio clock. */
  private automate(mix: RunningMix, swapAt: number, hurry: boolean) {
    const ctx = this.ctx!;
    const { plan } = mix;
    const out = this.decks![mix.from];
    const inc = this.decks![mix.to];
    const beat = plan.outBeat / (out.el.playbackRate || 1);
    const now = ctx.currentTime + 0.01;
    const T = Math.max(now + 0.05, swapAt);
    const left = Number.isFinite(out.el.duration) ? (out.el.duration - mix.at) / (out.el.playbackRate || 1) - 0.1 : 4;
    const hold = (p: AudioParam) => {
      const v = p.value;
      p.cancelScheduledValues(ctx.currentTime);
      p.setValueAtTime(v, now);
    };
    [out.fader.gain, out.low.gain, out.highpass.frequency, out.lowpass.frequency, out.echo.gain, out.reverb.gain].forEach(hold);
    const line = (p: AudioParam, v0: number, t0: number, v1: number, t1: number, exponential = false) => {
      const a = Math.max(now, t0);
      if (t1 <= a) { p.setValueAtTime(v1, a); return; }
      p.setValueAtTime(v0, a);
      if (exponential) p.exponentialRampToValueAtTime(v1, t1); else p.linearRampToValueAtTime(v1, t1);
    };
    const fade = (p: AudioParam, shape: Float32Array<ArrayBuffer>, t0: number, t1: number) => {
      const a = Math.max(now + 0.005, t0); // after hold(): a curve may not touch another event
      if (t1 - a < 0.02) { p.setValueAtTime(shape[64], a); return; }
      p.setValueCurveAtTime(shape, a, t1 - a);
    };
    this.echoDelay!.delayTime.setValueAtTime(Math.min(2.4, beat * 0.75), now);

    let tail: number;
    // Each kind of change has two transitions; everybody hears the same one
    const second = plan.change !== undefined && ((plan.pick ?? 0) * 7) % 1 >= 0.5;
    if (plan.change === 'up' && second) {
      // First the bass leaves, then everything else rises in the echo, and the new song brings it all back
      tail = 0.05;
      line(out.low.gain, 0, T - 8 * beat, BASS_OUT, T - 5 * beat);
      line(out.highpass.frequency, CLOSED, T - 4 * beat, 1500, T, true);
      line(out.echo.gain, 0, T - 3 * beat, 0.85, T - 0.5 * beat);
      out.echo.gain.setValueAtTime(0.85, Math.max(now + 0.01, T - 0.02));
      out.echo.gain.linearRampToValueAtTime(0, T + 0.03);
      line(out.fader.gain, 1, T - 0.015, 0, T + 0.02);
      line(inc.fader.gain, 0, T - 0.02, 1, T);
    } else if (plan.change === 'down' && second) {
      // The old song drifts away in long echoes, the new one opens slowly like a door
      tail = Math.max(0.4, Math.min(left, 4));
      line(out.echo.gain, 0, T - 5 * beat, 0.8, T - beat);
      line(out.lowpass.frequency, OPEN, T - 6 * beat, 1300, T, true);
      fade(out.fader.gain, FADE_OUT, T - 3 * beat, T + tail * 0.6);
      line(out.echo.gain, 0.8, Math.max(now + 0.02, T + 0.01), 0, T + tail);
      line(inc.lowpass.frequency, 600, T - 0.02, OPEN, T + 4, true);
      fade(inc.fader.gain, FADE_IN, T - 0.02, T + 2.5);
    } else if (plan.change === 'new' && second) {
      // Like turning the dial: the old station gets thin and is gone, the new one comes in thin and opens up
      tail = 0.05;
      line(out.highpass.frequency, CLOSED, T - 4 * beat, 900, T - beat, true);
      line(out.lowpass.frequency, OPEN, T - 4 * beat, 1700, T - beat, true);
      line(out.reverb.gain, 0, T - 3 * beat, 0.6, T - beat);
      out.reverb.gain.linearRampToValueAtTime(0, T + 0.04);
      // Its echo bridges the way to the new one
      line(out.echo.gain, 0, T - 3 * beat, 0.8, T - beat);
      out.echo.gain.setValueAtTime(0.8, Math.max(now + 0.01, T - 0.02));
      out.echo.gain.linearRampToValueAtTime(0, T + 0.05);
      line(out.fader.gain, 1, T - 0.4 * beat, 0, T + 0.01);
      line(inc.highpass.frequency, 900, T - 0.02, CLOSED, T + 3 * beat, true);
      line(inc.lowpass.frequency, 1700, T - 0.02, OPEN, T + 3 * beat, true);
      line(inc.fader.gain, 0, T - 0.03, 1, T);
    } else if (plan.change === 'up') {
      // The old song climbs away over two bars and the new one drops with full force
      tail = 0.05;
      line(out.highpass.frequency, CLOSED, T - 8 * beat, 900, T, true);
      line(out.reverb.gain, 0, T - 4 * beat, 0.5, T);
      out.reverb.gain.linearRampToValueAtTime(0, T + 0.04);
      line(out.fader.gain, 1, T - 0.015, 0, T + 0.02);
      line(inc.fader.gain, 0, T - 0.02, 1, T);
    } else if (plan.change === 'down') {
      // The old song sinks under water into a large room, the new one slowly comes out of it
      tail = Math.max(0.4, Math.min(left, 4));
      line(out.lowpass.frequency, OPEN, T - 8 * beat, 420, T, true);
      line(out.reverb.gain, 0, T - 8 * beat, 0.8, T);
      out.reverb.gain.linearRampToValueAtTime(0, T + tail);
      fade(out.fader.gain, FADE_OUT, T - beat, T + tail);
      fade(inc.fader.gain, FADE_IN, T - 0.02, T + Math.min(3, tail));
    } else if (plan.change === 'new') {
      // The old song is cut off, for one beat only its echo is left, and then something else
      tail = 0.05;
      line(out.echo.gain, 0, T - 4 * beat, 1, T - 1.5 * beat);
      line(out.highpass.frequency, CLOSED, T - 4 * beat, 300, T - beat, true);
      line(out.fader.gain, 1, T - beat - 0.02, 0, T - beat);
      out.echo.gain.setValueAtTime(1, Math.max(now + 0.01, T - 0.03));
      out.echo.gain.linearRampToValueAtTime(0, T + 0.03);
      line(inc.fader.gain, 0, T - 0.02, 1, T);
    } else if (plan.beats > 0) {
      // Both songs in time: the new one comes in without bass, and the bass changes over on the "one"
      const start = hurry && mix.started ? now : Math.max(now, T - plan.beats * beat);
      tail = Math.max(0.4, Math.min(left, (plan.kind === 'blend' ? 8 : 4) * beat));
      if (hurry && mix.started) {
        [inc.fader.gain, inc.low.gain, inc.lowpass.frequency].forEach(hold);
        inc.lowpass.frequency.exponentialRampToValueAtTime(OPEN, T);
        inc.fader.gain.linearRampToValueAtTime(1, T);
      } else {
        fade(inc.fader.gain, FADE_IN, start, start + (T - start) * 0.8);
        inc.low.gain.setValueAtTime(BASS_OUT, now);
        if (plan.kind === 'swap') line(inc.lowpass.frequency, 500, start, OPEN, T, true);
      }
      inc.low.gain.setValueAtTime(BASS_OUT, Math.max(now, T - 0.03));
      inc.low.gain.linearRampToValueAtTime(0, T + 0.01);
      out.low.gain.setValueAtTime(0, Math.max(now, T - 0.03));
      out.low.gain.linearRampToValueAtTime(BASS_OUT, T + 0.02);
      line(out.highpass.frequency, CLOSED * 4, T, 1100, T + tail, true);
      fade(out.fader.gain, FADE_OUT, T + 0.03, T + tail);
      line(out.echo.gain, 0, T + tail * 0.4, 0.45, T + tail * 0.8);
      line(out.echo.gain, 0.45, T + tail * 0.8, 0, T + tail);
    } else if (plan.kind === 'drop') {
      // Different tempo: the old song flies away in the echo, the new one lands on its "one"
      tail = 0.05;
      line(out.highpass.frequency, CLOSED, T - 4 * beat, 420, T, true);
      line(out.echo.gain, 0, T - 2 * beat, 0.9, T - 0.5 * beat);
      out.echo.gain.setValueAtTime(0.9, Math.max(now, T - 0.02));
      out.echo.gain.linearRampToValueAtTime(0, T + 0.03);
      line(out.reverb.gain, 0, T - 2 * beat, 0.35, T);
      out.reverb.gain.linearRampToValueAtTime(0, T + 0.04);
      line(out.fader.gain, 1, T - 0.015, 0, T + 0.02);
      line(inc.fader.gain, 0, T - 0.02, 1, T);
    } else {
      // Quiet passage: dissolve in a large room
      const slow = plan.kind === 'fade' && !hurry;
      tail = Math.max(0.4, Math.min(left, slow ? 4 : 3 * beat));
      const from = T - (hurry ? 2 : 4) * beat;
      line(out.reverb.gain, 0, from, slow ? 0.3 : 0.75, T);
      out.reverb.gain.linearRampToValueAtTime(0, T + tail);
      line(out.lowpass.frequency, OPEN, from, slow ? 5000 : 1100, T + tail, true);
      fade(out.fader.gain, FADE_OUT, T - (slow ? 0 : beat), T + tail);
      fade(inc.fader.gain, FADE_IN, T - 0.02, T + Math.min(slow ? 2.5 : 1, tail));
    }

    later(Math.max(0, (T - ctx.currentTime) * 1000), () => {
      if (mix.token !== this.mixToken) return;
      mix.swapped = true;
      this.live = mix.to;
      mix.onSwap(mix.to);
    });
    later(Math.max(0, (T + tail - ctx.currentTime) * 1000 + 150), () => {
      if (mix.token !== this.mixToken) return;
      out.el.pause();
      this.resetDeck(out, 0);
      this.running = null;
      this.glideToNormal(inc.el);
      if (this.upNext && this.upNext !== inc.url) this.preload(this.upNext);
    });
  }

  /** Keeps the new song's beat on the old one's, like a DJ with a hand on the jog wheel. */
  private async follow(mix: RunningMix) {
    const out = this.decks![mix.from];
    const inc = this.decks![mix.to];
    const outRate = out.el.playbackRate || 1;
    const recent: number[] = [];
    const begun = performance.now();
    let set = mix.rate;
    let changed = 0;
    let turn = 0;
    while (mix.token === this.mixToken && this.running === mix && !out.el.paused) {
      await sleep(40);
      if (mix.token !== this.mixToken || (mix.swapped && mix.plan.beats === 0)) break;
      if (inc.el.seeking || inc.el.readyState < 3 || inc.el.currentTime === 0) { recent.length = 0; continue; }
      const before = inc.lags.length;
      // Listening is work, so once both positions are known it is only checked now and then, one deck at a time
      turn++;
      const every = PHONE ? 10 : 4;
      if (out.lags.length < 9 || turn % every === 0) this.listen(out);
      // A freshly started deck needs a moment before there is enough to hear
      if (performance.now() - begun > 650 && (inc.lags.length < 9 || turn % every === every >> 1)) this.listen(inc);
      if (before === 0 && inc.lags.length > 0) recent.length = 0;
      const wanted = mix.plan.swapIn + (out.el.currentTime + out.lag - mix.at) / outRate * mix.rate;
      recent.push(inc.el.currentTime + inc.lag - wanted);
      if (recent.length < 4) continue;
      if (recent.length > 7) recent.shift();
      const error = [...recent].sort((a, b) => a - b)[recent.length >> 1];
      const open = inc.fader.gain.value;
      const heard = open > 0.05;
      const limit = open > 0.5 ? 0.012 : heard ? 0.04 : 0.25;
      // Every change of speed can be heard a little, so audible songs are corrected rarely, and only when it matters
      if (heard && performance.now() - changed < 400) continue;
      const nudge = Math.abs(error) < (!heard ? 0.005 : set === mix.rate ? 0.014 : 0.006) ? 0 : Math.max(-limit, Math.min(limit, -error * (heard ? 1 : 3)));
      const rate = mix.rate * (1 + nudge);
      if (Math.abs(rate - set) > 0.0015 || (nudge === 0 && set !== mix.rate)) {
        set = nudge === 0 ? mix.rate : rate;
        inc.el.playbackRate = set;
        changed = performance.now();
        if (!heard) recent.length = 0;
      }
    }
    if (mix.token === this.mixToken && mix.plan.beats === 0) inc.el.playbackRate = 1;
  }

  /** Slowly returns the new song to its own tempo. */
  private glideToNormal(el: HTMLAudioElement) {
    this.stopGlide();
    this.glideTimer = window.setInterval(() => {
      const off = el.playbackRate - 1;
      if (Math.abs(off) <= 0.0015) {
        el.playbackRate = 1;
        this.stopGlide();
      } else {
        el.playbackRate -= Math.sign(off) * 0.0015;
      }
    }, 250);
  }

  /** Picks the next sweeper: each one of its kind plays before any comes back, also after the page was closed. */
  private drawSweeper(pool: SweeperPool): Sweeper {
    const fits = (l: Sweeper) => !l.when || this.fits(l.when);
    // The others wait in the bag for their moment
    if (!this.sweeperBags[pool]?.some(fits)) this.sweeperBags[pool] = freshest(linesOf(pool), s => s.file);
    const bag = this.sweeperBags[pool]!;
    let at = bag.length - 1;
    while (at > 0 && !fits(bag[at])) at--;
    const [next] = bag.splice(at, 1);
    if (pool !== 'fx') remember(next.file);
    return next;
  }

  private aboutNext: SweeperPool | undefined;
  /** How lately something from this pool was heard, -1 for never. */
  private poolAt(pool: SweeperPool) { return Math.max(-1, ...linesOf(pool).map(l => heard.lastIndexOf(l.file))); }

  /** Keeps one decoded sweeper per pool ready, so it fires exactly on the transition. */
  private queueSweeper(pool: SweeperPool, wanted?: Sweeper): QueuedSweeper | null {
    const ctx = this.ctx;
    if (!ctx) return null;
    const sweeper = wanted ?? this.drawSweeper(pool);
    const queued: QueuedSweeper = {
      sweeper,
      buffer: fetch(`sweepers/${sweeper.file}`)
        .then(res => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.arrayBuffer();
        })
        .then(data => ctx.decodeAudioData(data))
        .catch(err => {
          console.warn(`[Magixly FM] Sweeper ${sweeper.file} se nepodařilo načíst:`, err);
          return null;
        })
    };
    this.sweeperQueue[pool] = queued;
    return queued;
  }

  /** Fades out the sweeper that is playing (or still loading) and brings the music back up. */
  public stopSweeper() {
    this.sweeperToken++;
    if (!this.ctx || !this.duckGain || !this.activeSweeper) return;
    const now = this.ctx.currentTime;
    const { source, gain } = this.activeSweeper;
    this.activeSweeper = null;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(0, now, 0.03);
    source.stop(now + 0.2);
    this.duckGain.gain.cancelScheduledValues(now);
    this.duckGain.gain.setTargetAtTime(1, now, 0.12);
  }

  /**
   * Plays a pre-produced Magixly sweeper and ducks the music under it until the voice and impact are over.
   * landAt: when the main impact should land, in seconds from now (used to hit the incoming track's entrance).
   * maxWait: give up when the file is not ready in time, so it never fires late into the next song.
   */
  /** The spoken line the radio's owner plays for everybody: `pick` (0 to 1) makes it the same one everywhere. */
  private cues = new Map<string, Promise<AudioBuffer | null>>();
  private cueBags: Partial<Record<Cue, string[]>> = {};
  private saying: { source: AudioBufferSourceNode; gain: GainNode } | null = null;
  private nearAt = 0;

  private loadCue(name: string): Promise<AudioBuffer | null> {
    let cue = this.cues.get(name);
    if (!cue) {
      cue = fetch(`sweepers/${name.includes('/') ? name : `ui/${name}`}.mp3`).then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`HTTP ${r.status}`)))).then(d => this.ctx!.decodeAudioData(d)).catch(() => null);
      this.cues.set(name, cue);
    }
    return cue;
  }

  /** Whether a spoken line or an effect is just playing. */
  public get speaking(): boolean { return this.activeSweeper !== null; }

  /** A short sound over the music. Every one of its kind plays before any comes back. */
  public async cue(kind: Cue) {
    const ctx = this.ctx;
    if (!ctx || !this.limiter || !this.duckGain) return;
    if (kind === 'near') { // others press all the time in a full radio
      if (performance.now() - this.nearAt < 1200) return;
      this.nearAt = performance.now();
    }
    const spoken = isSpoken(kind);
    if (spoken && !this.voice) return;
    if (!this.cueBags[kind]?.length) this.cueBags[kind] = freshest(cuesOf(kind, CUES[kind]), n => n);
    const name = this.cueBags[kind]!.pop()!;
    remember(name);
    const asked = performance.now();
    const buffer = await this.loadCue(name);
    if (spoken) this.cues.delete(name);
    if (!buffer || performance.now() - asked > (spoken ? 1500 : 700)) return;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    if (spoken) gain.gain.value = CUE_GAIN * this.voice / USUAL;
    source.connect(gain);
    gain.connect(this.limiter);
    source.start();
    // Two people never speak over each other
    if (spoken) { this.hush(); this.saying = { source, gain }; }
    source.onended = () => { gain.disconnect(); if (this.saying?.source === source) this.saying = null; };
    if (spoken && !this.activeSweeper) {
      const duck = this.duckGain.gain;
      duck.cancelScheduledValues(ctx.currentTime);
      duck.setTargetAtTime(this.duckTo(0.35), ctx.currentTime, 0.06);
      duck.setTargetAtTime(1, ctx.currentTime + Math.max(0.75, buffer.duration - 0.7), 0.3);
    }
  }

  private hush() { // somebody else is about to speak
    if (!this.ctx || !this.saying) return;
    this.saying.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
    this.saying = null;
  }

  /** Quiet lines need the music to step back less. */
  private duckTo(depth: number) { return 1 - (1 - depth) * Math.min(1, Math.sqrt(this.voice / USUAL)); }

  /** How loud the spoken lines are, 0 to 1; 0 turns them off, the effects stay. */
  public setVoice(level: number) {
    this.voice = Math.max(0, Math.min(1, level));
    if (!this.voice) { this.hush(); this.stopSweeper(); }
  }

  /** Whether a line makes sense right now (App.tsx knows what is on the page). */
  private fits: (when: When) => boolean = () => true;
  private fitting(pool: SweeperPool) { return linesOf(pool).filter(l => !l.when || this.fits(l.when)); }
  public setFits(fits: (when: When) => boolean) { this.fits = fits; }

  /** Who has just tuned in hears music first. */
  public get settled() { return performance.now() - this.tunedAt > 45000; }

  public speak(pool: SweeperPool, pick: number) {
    if (!this.voice || !this.settled) return;
    const list = this.fitting(pool);
    if (!list.length) return;
    this.queueSweeper(pool, pickFrom(list, pick));
    void this.playSweeper(pool);
  }

  public async playSweeper(pool: SweeperPool, landAt = 0, maxWait = 4) {
    if (!this.ctx) return;
    this.stopSweeper();
    this.hush();
    const token = this.sweeperToken;
    const ctx = this.ctx;
    const requestedAt = ctx.currentTime;
    const requestedMs = performance.now();

    const queued = this.sweeperQueue[pool] ?? this.queueSweeper(pool);
    if (!queued) return;
    const buffer = await queued.buffer;
    if (this.sweeperQueue[pool] === queued) this.queueSweeper(pool);
    if (!buffer || token !== this.sweeperToken || !this.limiter || !this.duckGain) return;
    if ((performance.now() - requestedMs) / 1000 > maxWait) return;

    const { hit, voiceEnd } = queued.sweeper;
    const start = Math.max(ctx.currentTime + 0.02, requestedAt + landAt - hit);
    const release = start + Math.max(hit, voiceEnd);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = pool === 'fx' ? FX_GAIN : VOICE_GAIN * this.voice / USUAL;
    source.connect(gain);
    gain.connect(this.limiter);
    source.start(start);

    const active = { source, gain };
    this.activeSweeper = active;
    source.onended = () => {
      gain.disconnect();
      if (this.activeSweeper === active) this.activeSweeper = null;
    };

    const duck = this.duckGain.gain;
    duck.cancelScheduledValues(ctx.currentTime);
    duck.setTargetAtTime(pool === 'fx' ? 0.85 : this.duckTo(VOICE_DUCK), start, 0.07);
    duck.setTargetAtTime(1, release, 0.35);
  }

  /** A soft effect that lands on the change; every other one speaks, unless the listener does not want it. */
  private playMixSweeper(plan: MixPlan, landAt: number) {
    const change = this.voice && this.settled ? spokenPool(plan) : plan.change && 'fx';
    if (change) { void this.playSweeper(change, landAt, 2.5); return; }
    this.transitionCount++;
    const speaks = this.voice > 0 && this.settled && this.transitionCount % 2 === 0;
    const pool: SweeperPool = !speaks ? 'fx' : this.aboutNext ?? (['transition', 'whisper', 'transition', 'station'] as const)[this.transitionCount / 2 % 4];
    // Two songs flowing together need no effect, and a late one would only get in the way
    if (!speaks && plan.kind === 'blend') return;
    const hit = this.sweeperQueue[pool]?.sweeper.hit ?? 0;
    if (!speaks && hit > landAt + 0.05) return;
    void this.playSweeper(pool, landAt, 1.2);
  }

  /** Real Web Audio hardware output latency in seconds (prevents lyrics from leading audio). */
  public getOutputLatency(): number {
    if (!this.ctx) return 0;
    const base = Number(this.ctx.baseLatency || 0);
    const out = Number((this.ctx as AudioContext & { outputLatency?: number }).outputLatency || 0);
    const total = base + out;
    if (!Number.isFinite(total) || total < 0) return 0;
    return Math.min(0.6, total);
  }
}

export const djEngine = new MagixlyDjEngine();
