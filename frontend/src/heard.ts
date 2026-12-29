import type { LyricLine } from './types';

const plain = (text: string) => text.toLowerCase().normalize('NFD').replace(/\([^)]*\)|[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim();

/** From which second people can tell whether they like a song: once its first chorus is over, after a fifth of a song where none is known, and in 45 s at the latest. */
export function heardEnough(lines: LyricLine[], title: string, length: number): number {
  const sung = lines.filter(l => !l.isDotLine && l.end > l.start);
  const times = new Map<string, number>();
  for (const l of sung) times.set(plain(l.text), (times.get(plain(l.text)) ?? 0) + 1);
  let chorus = sung.filter(l => plain(l.text).includes(' ') && times.get(plain(l.text))! > 1);
  // Nearly everything comes again: then the lines with the name of the song are the chorus
  if (chorus.length > sung.length * 0.75) chorus = sung.filter(l => plain(title).length > 3 && plain(l.text).includes(plain(title)));
  let end = 0, from = 0;
  for (const l of chorus) {
    if (end && l.start - end > 6) {
      if (end - from > 5) break;
      from = 0;
    }
    from ||= l.start;
    end = Math.max(end, l.end);
  }
  return Math.min(45, Math.max(20, end - from > 5 ? end : length * 0.2));
}
