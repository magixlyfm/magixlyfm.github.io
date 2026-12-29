export type DjTransitionMode = 'echo_out' | 'bass_swap' | 'beat_roll' | 'filter_sweep';

export interface RadioTrack {
  /** What can be said about the song on air: 'hit', 'rock', '1980', 'slow'… (programme.cjs) */
  about?: string[];
  /** People voted for it before, but it did not win then */
  wish?: boolean;
  id: string;
  title: string;
  artist: string;
  duration: number;
  coverUrl: string;
  /** Evens out the loudness of songs */
  gain?: number;
  /** Tells two playings of the same song apart (songs from the owner's queue) */
  play?: number;
  /** Why it is in the vote */
  role?: 'sure' | 'rare' | 'other';
}

/** A way to go when people do not like the song: more energy, less, or another style. */
export type Way = 'up' | 'down' | 'new';
/** Or the song they have voted for already. */
export type Choice = Way | 'queue' | 'next' | 'era' | 'style' | `era:${number}` | `style:${string}`;

export interface Reactions { likes: number; dislikes: number; mine: 'like' | 'dislike' | null }

export interface Poll {
  until: number;
  length: number;
  /** The second question: which time or style */
  about?: 'era' | 'style' | null;
  /** `now`: the decade or style of the song on air, for the choices that lead to the second question */
  options: { id: Choice; now?: number | string | null; track?: RadioTrack }[];
  counts: Record<string, number>;
  mine: string | null;
  result: Choice | 'stay' | null;
}

/** How to go from one song to the next (made by backend/mix.cjs). */
export interface MixPlan {
  kind: 'blend' | 'swap' | 'quick' | 'drop' | 'wash' | 'fade';
  /** Position in the old song where the new one takes over */
  at: number;
  /** Position in the new song at that moment */
  swapIn: number;
  /** Beats both songs play together before that */
  beats: number;
  rate: number;
  outBeat: number;
  /** Bar lines of the old song around the change */
  bars: number[];
  trimOut: number;
  trimIn: number;
  /** The listeners changed the song: its own transition and spoken line (`pick` 0-1 chooses which) */
  change?: Way;
  /** It is the song they voted for */
  asked?: boolean;
  /** Which decade or style they chose, such as era:1980 */
  topic?: string;
  pick?: number;
  /** The song won the vote: which lines fit it, compared with the one before (faster, slower, style:rock…) */
  voted?: string;
  /** What the radio knows about the coming song: hit, gem, rock, 1990, party, slow… */
  about?: string[];
}

export interface RadioState {
  roundId: number;
  serverNow: number;
  currentTrack: RadioTrack | null;
  nextTrack: RadioTrack | null;
  /** Picked by the radio's owner, so there is nothing to vote about. */
  chosenNext?: RadioTrack | null;
  startedAt: number;
  duration: number;
  transitionMode: DjTransitionMode;
  songCandidates: RadioTrack[];
  songVoteCounts: Record<string, number>;
  mySongVote: string | null;
  listeners: number;
  history: RadioTrack[];
  reactions?: Reactions;
  poll?: Poll | null;
  /** This radio can try other lyrics when somebody says they are wrong */
  lyricsHelp?: number;
}

export interface LyricWord {
  start: number;
  end: number;
  text: string;
  isBG?: boolean;
}

export interface LyricLine {
  start: number;
  end: number;
  text: string;
  words?: LyricWord[];
  bgWords?: LyricWord[];
  isSyllable?: boolean;
  isBG?: boolean;
  isDuet?: boolean;
  isCountdown?: boolean;
  isDotLine?: boolean;
  singerName?: string;
}
