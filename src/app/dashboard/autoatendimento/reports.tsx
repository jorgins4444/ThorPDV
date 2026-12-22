'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { fmtDocument } from '@/lib/br-document';
import { localDay, money } from '@/lib/totem/rules';
import { selfServiceOrderCancel, selfServiceReport } from './actions';
import { Panel } from './manager';
import { explain, METHOD, type Order, type Run } from './shared';
import css from './manager.module.css';
import old from './self-service.module.css';

const STATUS = { open: 'Esperando no caixa', paid: 'Finalizada', cancelled: 'Cancelada' };
const hour = (v: string) => new Date(v).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
type Report = { orders: number; paid: number; cancelled: number; total: number; methods: { method: string; count: number; total: number }[]; products: { name: string; quantity: number; total: number }[] };
const back = (days: number) => { const d = new Date(); d.setDate(d.getDate() - days); return localDay(d); };

export function ReportsPage({ orders, direct, run, busy }: { orders: Order[]; direct: boolean; run: Run; busy: boolean }) {
  const [period, setPeriod] = useState(() => ({ from: back(0), to: back(0) }));
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    void selfServiceReport(period.from, period.to).catch(() => null).then(r => { if (!alive) return; if (r?.ok) { setReport(r as unknown as Report); setError(''); } else { setReport(null); setError(explain(r?.error)); } });
    return () => { alive = false; };
  }, [period, orders]);
  const waiting = orders.filter(o => o.status === 'open').length;
  return <>
    <Panel mark="chart" title="Vendas do autoatendimento">
      <div className={css.line}>{([['Hoje', 0], ['7 dias', 6], ['30 dias', 29]] as const).map(([label, days]) => <button key={label} type="button" className={css.plain} aria-pressed={period.from === back(days) && period.to === back(0)} onClick={() => setPeriod({ from: back(days), to: back(0) })}>{label}</button>)}
        <label className={css.which}>De<input className={css.entry} type="date" value={period.from} onChange={e => e.target.value && setPeriod(p => ({ ...p, from: e.target.value }))} /></label><label className={css.which}>Até<input className={css.entry} type="date" value={period.to} onChange={e => e.target.value && setPeriod(p => ({ ...p, to: e.target.value }))} /></label></div>
      {error && <p className={css.bad} role="alert">{error}</p>}
      {report && <><div className={css.sums}><p><span>Vendido</span><b>{money(report.total)}</b></p><p><span>Vendas</span><b>{report.paid}</b></p><p><span>Valor médio</span><b>{money(report.paid ? report.total / report.paid : 0)}</b></p><p><span>Canceladas</span><b>{report.cancelled}</b></p></div>
        <div className={css.halves}><div><h3>Por forma de pagamento</h3>{report.methods.length ? <ul className={css.rows}>{report.methods.map(m => <li key={m.method}><span>{METHOD[m.method] ?? m.method}</span><small>{m.count} {m.count === 1 ? 'venda' : 'vendas'}</small><b>{money(m.total)}</b></li>)}</ul> : <p className={css.lead}>Nenhuma venda no período.</p>}</div>
          <div><h3>Mais vendidos</h3>{report.products.length ? <ul className={css.rows}>{report.products.map(p => <li key={p.name}><span>{p.name}</span><small>{p.quantity} un.</small><b>{money(p.total)}</b></li>)}</ul> : <p className={css.lead}>Nenhuma venda no período.</p>}</div></div></>}
    </Panel>
    <Panel mark="list" title="Vendas de hoje">
      {waiting > 0 ? <div className={css.line}><p className={css.lead}>{waiting} {waiting === 1 ? 'pedido feito' : 'pedidos feitos'} antes da venda direta {waiting === 1 ? 'espera' : 'esperam'} no caixa. Receba pelo Totem do Operador ou cancele.</p><Link href="/totem" prefetch={false} className={css.blue}>Abrir Totem do Operador</Link></div>
        : direct && <p className={css.lead}>A venda já sai finalizada no totem. Para cancelar uma, use Operações de Caixa.</p>}
      {orders.length ? <div className={old.page}><div className={old.scroll}><table><thead><tr><th>{direct ? 'Venda' : 'Nº'}</th><th>Hora</th><th>Cliente</th><th>Itens</th><th>Pagamento</th><th>Total</th><th>Situação</th><th aria-label="Ações" /></tr></thead><tbody>
        {orders.map(o => <tr key={o.id}><td><b>{o.sale_number ?? o.number}</b></td><td>{hour(o.created_at)}</td><td>{o.customer_name || '—'}{o.consumer_document && <small>{fmtDocument(o.consumer_document)}</small>}</td><td title={o.items.map(i => `${i.quantity}x ${i.name}`).join('\n')}>{o.items.reduce((s, i) => s + i.quantity, 0)}</td><td>{o.payments ? o.payments.map(p => <div key={p.method}>{METHOD[p.method]} {money(p.amount)}</div>) : METHOD[o.payment_method]}</td><td>{money(o.total)}</td>
          <td><span className={old[o.status]}>{STATUS[o.status]}</span></td>
          <td>{o.status === 'open' && <button type="button" className={old.link} disabled={busy} onClick={() => { if (window.confirm(`Cancelar o pedido ${o.number}?`)) void run(() => selfServiceOrderCancel(o.id), `Pedido ${o.number} cancelado.`); }}>Cancelar</button>}</td></tr>)}
      </tbody></table></div></div> : <p className={css.empty}>As vendas feitas nos totens aparecem aqui.</p>}
    </Panel>
  </>;
}
