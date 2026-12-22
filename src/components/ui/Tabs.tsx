'use client';

import type { KeyboardEvent, ReactNode } from 'react';
import styles from './ui.module.css';

export type TabItem = { value: string; label: ReactNode };

/** Abas controladas. Setas ← → trocam de aba. */
export function Tabs({ items, value, onChange, label }: { items: TabItem[]; value: string; onChange: (value: string) => void; label?: string }) {
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const index = items.findIndex(item => item.value === value);
    const next = items[(index + (event.key === 'ArrowRight' ? 1 : -1) + items.length) % items.length];
    if (next) onChange(next.value);
  }
  return (
    <div className={styles.tabs} role="tablist" aria-label={label} onKeyDown={onKeyDown}>
      {items.map(item => {
        const active = item.value === value;
        return (
          <button key={item.value} type="button" role="tab" aria-selected={active} tabIndex={active ? 0 : -1} className={[styles.tab, active && styles.tabActive].filter(Boolean).join(' ')} onClick={() => onChange(item.value)}>
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
