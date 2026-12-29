import React, { useEffect, useRef, useState } from 'react';

/** Text that rolls to its new value: the old one leaves upwards, the new one comes from below. */
export function Swap({ text, className, as: Tag = 'span' }: { text: string; className?: string; as?: 'span' | 'h1' | 'h2' | 'p' }) {
  const [shown, setShown] = useState<{ now: string; before: string | null; turn: number }>({ now: text, before: null, turn: 0 });
  if (shown.now !== text) setShown({ now: text, before: shown.now, turn: shown.turn + 1 });
  return (
    <Tag className={`mo-swap ${className ?? ''}`}>
      <span key={shown.turn} className={shown.turn ? 'mo-in' : undefined}>{shown.now}</span>
      {shown.before !== null && <span key={`b${shown.turn}`} className="mo-out" aria-hidden="true">{shown.before}</span>}
    </Tag>
  );
}

const LEAVE = 380;

/** Keeps the items that have just been removed for a moment, so they can leave gracefully. */
export function useDeparting<T extends { id: string }>(items: T[]): { item: T; leaving: boolean }[] {
  const [gone, setGone] = useState<T[]>([]);
  const last = useRef<T[]>(items);
  const ids = items.map(i => i.id).join('|');
  useEffect(() => {
    const removed = last.current.filter(o => !items.some(i => i.id === o.id));
    last.current = items;
    if (!removed.length) return;
    setGone(g => [...g, ...removed]);
    const timer = window.setTimeout(() => setGone(g => g.filter(x => !removed.includes(x))), LEAVE);
    return () => { window.clearTimeout(timer); setGone([]); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids]);
  return [...gone.filter(g => !items.some(i => i.id === g.id)).map(item => ({ item, leaving: true })), ...items.map(item => ({ item, leaving: false }))];
}
