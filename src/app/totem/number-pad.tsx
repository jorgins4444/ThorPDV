'use client';

import { useEffect, useRef, useState } from 'react';
import { documentValid, fmtDocument } from '@/lib/br-document';
import { round2, type TotemProduct } from '@/lib/totem/rules';
import styles from './totem.module.css';

/** O valor é só dígitos. Dinheiro entra em centavos e quantidade fracionada em milésimos, como em maquininha. */
export type PadMode = 'money' | 'qty' | 'weight' | 'percent' | 'doc';
export const padNumber = (mode: PadMode, digits: string) => mode === 'money' ? round2(Number(digits || 0) / 100) : mode === 'weight' ? Number(digits || 0) / 1000 : Number(digits || 0);
export const padDigits = (mode: PadMode, value: number) => value > 0 ? String(Math.round(mode === 'money' ? value * 100 : mode === 'weight' ? value * 1000 : value)) : '';
const LIMIT: Record<PadMode, number> = { money: 9, qty: 4, weight: 7, percent: 3, doc: 14 };

export function padText(mode: PadMode, digits: string) {
  if (mode === 'doc') return fmtDocument(digits) || '—';
  const value = padNumber(mode, digits);
  if (mode === 'money') return value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (mode === 'weight') return value.toLocaleString('pt-BR', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  return String(value);
}

export function NumberPad({ mode, digits, onChange, onEnter, fresh = false }: { mode: PadMode; digits: string; onChange: (d: string) => void; onEnter?: () => void; /** O primeiro toque substitui o valor sugerido. */ fresh?: boolean }) {
  const untouched = useRef(fresh);
  const press = (key: string) => {
    const base = untouched.current && key !== 'back' ? '' : digits;
    untouched.current = false;
    if (key === 'back') onChange(base.slice(0, -1));
    else if (key === 'clear') onChange('');
    else onChange((mode === 'doc' ? base + key : (base + key).replace(/^0+/, '')).slice(0, LIMIT[mode]));
  };
  const handler = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    handler.current = e => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') press('back');
      else if (e.key === 'Enter' && onEnter) { e.preventDefault(); onEnter(); }
    };
  });
  useEffect(() => {
    const listen = (e: KeyboardEvent) => handler.current(e);
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);
  return <div className={styles.pad}>
    {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(k => <button key={k} type="button" onClick={() => press(k)}>{k}</button>)}
    <button type="button" onClick={() => press('clear')} aria-label="Limpar">C</button>
    <button type="button" onClick={() => press('0')}>0</button>
    <button type="button" onClick={() => press('back')} aria-label="Apagar">⌫</button>
  </div>;
}

export function DocumentPad({ onDone, label = 'Usar na nota' }: { onDone: (digits: string) => void; label?: string }) {
  const [digits, setDigits] = useState('');
  const valid = documentValid(digits);
  const wrong = !valid && (digits.length === 11 || digits.length === 14);
  return <div className={styles.docPad}>
    <div className={styles.shown}><small>CPF ou CNPJ</small><b>{padText('doc', digits)}</b>{wrong && <em className={styles.badText}>Número inválido. Confira.</em>}</div>
    <NumberPad mode="doc" digits={digits} onChange={setDigits} onEnter={() => { if (valid) onDone(digits); }} />
    <button type="button" className={styles.go} disabled={!valid} onClick={() => onDone(digits)}>{label}</button>
  </div>;
}

/** Foto do cadastro: endereço direto ou a rota que entrega a imagem gravada no produto. */
export const photoOf = (p: TotemProduct, kiosk = false) => p.image_url || (p.image_version ? `/api/totem/foto?id=${p.id}&v=${p.image_version}${kiosk ? '&t=a' : ''}` : '');
