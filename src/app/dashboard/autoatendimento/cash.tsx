'use client';

import Link from 'next/link';
import { useState } from 'react';
import { money, num } from '@/lib/totem/rules';
import { selfServiceCashOpen, selfServiceNfce } from './actions';
import { Panel } from './manager';
import { METHOD, type CashSession, type KioskCash, type PendingNote, type Run } from './shared';
import css from './manager.module.css';

const day = (v: string) => v.slice(0, 10).split('-').reverse().join('/');
const at = (v: string) => new Date(v).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const amount = (raw: string) => { const n = Number(raw.replace(/\./g, '').replace(',', '.')); return Number.isFinite(n) ? Math.round(Math.max(n, 0) * 100) / 100 : 0; };
const sales = (n: number) => `${n} ${n === 1 ? 'venda' : 'vendas'}`;

/** Caixa próprio de cada totem: abre aqui, vende sozinho e fecha aqui, com a conferência por forma de pagamento. */
export function CashPage({ rows, error, busy, run, onChanged, onClose }: { rows: KioskCash[] | null; error: string; busy: boolean; run: Run; onChanged: () => Promise<void>; onClose: (k: KioskCash, c: CashSession) => void }) {
  if (error) return <p className={css.bad} role="alert">{error}</p>;
  if (!rows) return <p className={css.empty}>Carregando...</p>;
  if (!rows.length) return <Panel mark="till" title="Caixa do totem"><p className={css.lead}>Crie um totem em <b>Totens</b> para abrir o caixa dele.</p></Panel>;
  return <>{rows.map(k => <KioskTill key={k.id} kiosk={k} busy={busy} run={run} onChanged={onChanged} onClose={c => onClose(k, c)} />)}</>;
}

function KioskTill({ kiosk: k, busy, run, onChanged, onClose }: { kiosk: KioskCash; busy: boolean; run: Run; onChanged: () => Promise<void>; onClose: (c: CashSession) => void }) {
  const [opening, setOpening] = useState('');
  const open = async () => { const r = await run(() => selfServiceCashOpen(k.id, amount(opening)), `Caixa de ${k.name} aberto. O totem começa a vender em até um minuto.`); if (r) { setOpening(''); await onChanged(); } };
  const old = k.open.filter(c => !c.today);
  // Aberto, mas quem abriu foi desativado: o totem para até outra pessoa assumir.
  const cashReady = k.cash_ready ?? k.ready;
  const orphan = k.active && !cashReady && k.open.some(c => c.today);
  const canOpen = k.active && !cashReady && !orphan;
  return <Panel mark="till" title={`Caixa do totem ${k.name}`}>
    <div className={css.line}><span className={css.dot} data-tone={cashReady ? 'good' : 'bad'}>{cashReady ? 'Aberto' : 'Fechado'}</span><p className={css.lead}>{[k.code, k.branch].filter(Boolean).join(' · ')}{k.ready ? ` · vendendo sozinho${k.fiscal ? ' com NFC-e' : ''}` : cashReady ? ' · parado: falta a série de NFC-e' : k.active ? ' · o totem não vende com o caixa fechado' : ' · totem desligado'}</p></div>
    {orphan && <div className={css.till}><p className={css.warn}>Quem abriu este caixa não está mais ativo no sistema, e o totem parou de vender. Assuma o caixa para ele voltar.</p><div className={css.line}><button type="button" className={css.blue} disabled={busy} onClick={() => void open()}>Assumir o caixa</button></div></div>}
    {(k.pending?.length ?? 0) > 0 && <PendingNotes notes={k.pending!} busy={busy} run={run} onChanged={onChanged} />}
    {old.length > 0 && <p className={css.warn}>{old.length === 1 ? 'Há um caixa de outro dia' : `Há ${old.length} caixas de outros dias`} esperando a conferência.</p>}
    {k.open.map(c => <article key={c.id} className={css.till}>
      <header><h3>{c.today ? 'Caixa de hoje' : `Caixa de ${day(c.business_date)}`}</h3><small>Aberto em {at(c.opened_at)} · fundo {money(c.opening)}</small></header>
      <div className={css.sums}><p><span>Vendido</span><b>{money(c.sales_total)}</b></p><p><span>Vendas</span><b>{num(c.sales_count)}</b></p>{(c.payments ?? []).map(p => <p key={p.method}><span>{METHOD[p.method] ?? p.method}</span><b>{money(p.amount)}</b></p>)}</div>
      <div className={css.line}><button type="button" className={c.today ? css.plain : css.blue} disabled={busy} onClick={() => onClose(c)}>Conferir e fechar o caixa</button>{c.today && <p className={css.lead}>Ao fechar, o totem para de vender até você abrir de novo.</p>}</div>
    </article>)}
    {canOpen && (k.same_branch ? <form className={css.line} onSubmit={e => { e.preventDefault(); void open(); }}>
      <label className={css.which}>Dinheiro no totem ao abrir (opcional)<input className={css.entry} inputMode="decimal" value={opening} onChange={e => setOpening(e.target.value.replace(/[^\d,.]/g, ''))} placeholder="0,00" /></label>
      <button className={css.blue} disabled={busy}>Abrir caixa</button></form> : <p className={css.lead}>Para abrir, entre com um usuário da filial {k.branch}.</p>)}
    {k.closed.length > 0 && <div><h3>Últimos fechamentos</h3><ul className={css.rows}>{k.closed.map(c => <li key={c.id}><span>{day(c.business_date)}</span><small>Fechado em {at(c.closed_at)} · {sales(num(c.sales_count))}</small><b>{money(c.sales_total)}</b></li>)}</ul></div>}
    <p className={css.lead}>As vendas também aparecem em <Link href="/dashboard/vendas" prefetch={false}>Operações de Caixa</Link>. Se o dia virar com o caixa aberto, o totem continua vendendo em um caixa novo, e o anterior fica aqui para você conferir.</p>
  </Panel>;
}

/** Vendas gravadas que ficaram sem a NFC-e: SEFAZ fora do ar, produto sem dados fiscais. */
function PendingNotes({ notes, busy, run, onChanged }: { notes: PendingNote[]; busy: boolean; run: Run; onChanged: () => Promise<void> }) {
  const send = async (n: PendingNote) => { await run(() => selfServiceNfce(n.order_id), `NFC-e da venda ${n.sale_number ?? ''} autorizada.`); await onChanged(); };
  return <div className={css.till}><header><h3>{notes.length === 1 ? 'Uma venda sem NFC-e' : `${notes.length} vendas sem NFC-e`}</h3><small>A venda está gravada, mas a nota ainda não foi autorizada.</small></header>
    <ul className={css.rows}>{notes.map(n => <li key={n.order_id}><span>Venda {n.sale_number ?? '—'}</span><small>{at(n.created_at)}{n.reason ? ` · ${n.reason}` : ''}</small><b>{money(n.total)}</b><button type="button" className={css.plain} disabled={busy} onClick={() => void send(n)}>Emitir a nota</button></li>)}</ul></div>;
}
