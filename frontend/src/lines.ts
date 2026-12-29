import { SWEEPERS, type Sweeper, type SweeperPool } from './sweepers';
import { getLang, onLang, type Lang } from './i18n';

/**
 * Spoken lines in the language chosen in the settings. English is part of the page, the others are read
 * from sweepers/<language>/lines.json when somebody wants them. Until they are here (or if a language has none), English plays.
 */
interface Lines { pools: Partial<Record<SweeperPool, Sweeper[]>>; cues: Record<string, string[]> }
const SPOKEN: Lang[] = ['de', 'it', 'fr', 'ru'];
const have: Partial<Record<Lang, Lines>> = {};
const coming = new Set<Lang>();
const changed = new Set<() => void>();

function want(lang: Lang, tries = 3) {
  if (!SPOKEN.includes(lang) || have[lang] || coming.has(lang)) return;
  coming.add(lang);
  fetch(`sweepers/${lang}/lines.json`)
    .then(r => (r.ok ? r.json() as Promise<Lines> : Promise.reject(new Error(`HTTP ${r.status}`))))
    .then(lines => { have[lang] = lines; coming.delete(lang); if (getLang() === lang) changed.forEach(f => f()); })
    .catch(() => { coming.delete(lang); if (tries > 1) window.setTimeout(() => { if (getLang() === lang) want(lang, tries - 1); }, 8000); });
}
want(getLang());
onLang(() => { want(getLang()); changed.forEach(f => f()); });

/** Called when other lines than before are to be drawn from. */
export const onLines = (f: () => void) => { changed.add(f); };
/** Effects without a voice are the same for everybody. */
export const linesOf = (pool: SweeperPool): Sweeper[] => { const own = pool === 'fx' ? undefined : have[getLang()]?.pools[pool]; return own?.length ? own : SWEEPERS[pool]; };
/** Some kinds of lines are only in English; in another language something else is said instead of mixing the two. */
export const hasLines = (kind: string): boolean => { const own = have[getLang()]; return !own || Boolean(own.cues[kind]?.length || own.pools[kind as SweeperPool]?.length); };
export const cuesOf = (kind: string, english: string[]): string[] => { const own = have[getLang()]?.cues[kind]; return own?.length ? own : english; };
