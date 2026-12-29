import { useSyncExternalStore } from 'react';
import { TEXTS } from './texts';

export type Lang = 'cs' | 'en' | 'de' | 'it' | 'fr' | 'ru';
/** In the order they are offered, each by its own name. */
export const LANGS: [Lang, string][] = [['cs', 'Čeština'], ['en', 'English'], ['de', 'Deutsch'], ['it', 'Italiano'], ['fr', 'Français'], ['ru', 'Русский']];
const COLUMN: Record<Lang, number> = { cs: -1, en: 0, de: 1, it: 2, fr: 3, ru: 4 };
const KEY = 'magixly-fm-lang';
const known = (l: string | null | undefined): l is Lang => Boolean(l && l in COLUMN);

function first(): Lang {
  try {
    const saved = localStorage.getItem(KEY);
    if (known(saved)) return saved;
  } catch { /* ignore */ }
  for (const wanted of navigator.languages || [navigator.language]) {
    const l = wanted.slice(0, 2).toLowerCase();
    if (l === 'sk') return 'cs';
    if (known(l)) return l;
  }
  return 'en';
}

let lang: Lang = first();
document.documentElement.lang = lang;
const listening = new Set<() => void>();
const listen = (f: () => void) => { listening.add(f); return () => { listening.delete(f); }; };

export const getLang = () => lang;
export const onLang = (f: () => void) => { listening.add(f); };
export function setLang(l: Lang) {
  lang = l;
  document.documentElement.lang = l;
  try { localStorage.setItem(KEY, l); } catch { /* ignore */ }
  listening.forEach(f => f());
}
/** Draws the component again when the language changes. */
export const useLang = () => useSyncExternalStore(listen, getLang);

/** The Czech text is the key. `{x}` is filled in from `fill`. */
export function t(text: string, fill?: Record<string, string | number>): string {
  const said = lang === 'cs' ? text : TEXTS[text]?.[COLUMN[lang]] ?? text;
  return fill ? said.replace(/\{(\w+)\}/g, (all, k) => String(fill[k] ?? all)) : said;
}

/** Counted things: the forms are split by `|` in the order one, few, many (languages without `few` leave it out). */
export function tn(text: string, n: number, shown: string | number = n): string {
  const forms = t(text).split('|');
  const rule = new Intl.PluralRules(lang).select(n);
  const form = rule === 'one' ? forms[0] : rule === 'few' && forms.length > 2 ? forms[1] : forms[forms.length - 1];
  return form.replace('{n}', String(shown));
}

/** A name in the middle of a sentence. German keeps its capitals. */
export const inside = (name: string) => (lang === 'de' ? name : name[0].toLowerCase() + name.slice(1));
