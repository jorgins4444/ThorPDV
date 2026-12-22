'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import styles from './storefront.module.css';

/** Faixa que rola de lado, com setas quando há mais itens do que cabem na tela. */
export function Rail({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ start: true, end: true });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setEdge({ start: el.scrollLeft < 4, end: el.scrollLeft + el.clientWidth > el.scrollWidth - 4 });
    update();
    el.addEventListener('scroll', update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => { el.removeEventListener('scroll', update); observer.disconnect(); };
  }, [children]);

  const move = (way: number) => ref.current?.scrollBy({ left: way * ref.current.clientWidth * 0.8, behavior: 'smooth' });

  return <div className={styles.railBox}>
    <div ref={ref} className={styles.rail} role="group" aria-label={label}>{children}</div>
    {!(edge.start && edge.end) && <>
      <button type="button" className={`${styles.arrow} ${styles.arrowPrev}`} onClick={() => move(-1)} disabled={edge.start} aria-label={`${label}: anteriores`}>‹</button>
      <button type="button" className={`${styles.arrow} ${styles.arrowNext}`} onClick={() => move(1)} disabled={edge.end} aria-label={`${label}: próximos`}>›</button>
    </>}
  </div>;
}
