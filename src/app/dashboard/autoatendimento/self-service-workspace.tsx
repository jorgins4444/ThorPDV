'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { fmtDocument } from '@/lib/br-document';
import { money } from '@/lib/totem/rules';
import { selfServiceGet, selfServiceKioskSave, selfServiceOrderCancel, selfServiceSettingsSave } from './actions';
import { ProductPicker } from './product-picker';
import styles from './self-service.module.css';

type Kiosk = { id: string; name: string; active: boolean; activated: boolean; last_seen_at: string | null; branch: string; waiting_code: boolean };
type Order = { id: string; number: number; status: 'open' | 'paid' | 'cancelled'; customer_name: string | null; consumer_document: string | null; payment_method: string; total: number; created_at: string; kiosk: string | null; sale_number: number | null; items: { name: string; quantity: number }[] };
type Settings = { title: string; welcome: string; finish_message: string; ask_name: boolean; ask_document: boolean; methods: string[]; idle_seconds: number };
type Data = { settings: Settings; available_methods: { code: string; name: string }[]; product_count: number; blocked_count: number; kiosks: Kiosk[]; orders: Order[] };

const ERRORS: Record<string, string> = {
  migration_missing: 'O banco ainda não tem o Autoatendimento. Aplique a migração 20261226100000_totem_and_self_service.sql.',
  products_migration_missing: 'O banco ainda não tem a lista de produtos do totem. Aplique a migração 20261229120000_self_service_products.sql.',
  no_products_selected: 'Selecione pelo menos um produto.',
  module_disabled: 'O módulo Autoatendimento não está ligado para esta empresa. A ativação é feita no ThorControl.',
  invalid_session: 'Sua sessão terminou. Entre novamente.',
  method_required: 'Deixe pelo menos uma forma de pagamento.',
  invalid_idle_seconds: 'O tempo sem uso deve ficar entre 30 e 600 segundos.',
  invalid_name: 'Dê um nome ao totem, com até 60 letras.',
  self_service_order_not_open: 'Este pedido já foi recebido ou cancelado.',
};
const explain = (code: unknown) => ERRORS[String(code)] ?? 'Não foi possível concluir. Tente de novo.';
const METHOD: Record<string, string> = { cash: 'Dinheiro', pix: 'PIX', debit_card: 'Débito', credit_card: 'Crédito' };
const STATUS = { open: 'Esperando no caixa', paid: 'Pago', cancelled: 'Cancelado' };
const hour = (v: string) => new Date(v).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

export function SelfServiceWorkspace() {
  const [data, setData] = useState<Data | null>(null);
  const [form, setForm] = useState<Settings | null>(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState<{ name: string; code: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (first = false) => {
    const r = await selfServiceGet().catch(() => null);
    if (!r?.ok) { if (first) setError(explain(r?.error)); return; }
    const next = r as unknown as Data;
    setData(next);
    if (first) setForm(next.settings);
  }, []);
  useEffect(() => {
    const start = window.setTimeout(() => void load(true), 0);
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 15_000);
    return () => { window.clearTimeout(start); window.clearInterval(timer); };
  }, [load]);

  const reload = useCallback(() => void load(), [load]);

  async function run(work: () => Promise<{ ok?: boolean; error?: string; [k: string]: unknown }>, done: string) {
    setBusy(true); setNote(''); setError('');
    const r = await work().catch(() => null);
    setBusy(false);
    if (!r?.ok) { setError(explain(r?.error)); return null; }
    setNote(done); await load();
    return r;
  }
  async function kioskCode(payload: Record<string, unknown>, label: string) {
    const r = await run(() => selfServiceKioskSave(payload), '');
    if (r?.code) { setCode({ name: label, code: String(r.code) }); setName(''); }
  }

  if (!data || !form) return <div className={styles.page}><p className={styles.block} role={error ? 'alert' : undefined}>{error || 'Carregando...'}</p></div>;
  const open = data.orders.filter(o => o.status === 'open');
  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => setForm(f => f && ({ ...f, [key]: value }));

  return <div className={styles.page} data-own-style="">
    {error && <p className={styles.bad} role="alert">{error}</p>}
    {note && <p className={styles.good} role="status">{note}</p>}

    <section className={styles.block}>
      <header><div><h2>Pedidos de hoje</h2><p>{open.length ? `${open.length} esperando no caixa.` : 'Nenhum esperando no caixa.'} Receba pelo Totem do Operador, em Pedidos.</p></div><Link href="/totem" prefetch={false} className={styles.main}>Abrir Totem do Operador</Link></header>
      {data.orders.length ? <div className={styles.scroll}><table><thead><tr><th>Nº</th><th>Hora</th><th>Cliente</th><th>Itens</th><th>Pagamento</th><th>Total</th><th>Situação</th><th aria-label="Ações" /></tr></thead><tbody>
        {data.orders.map(o => <tr key={o.id}><td><b>{o.number}</b></td><td>{hour(o.created_at)}</td><td>{o.customer_name || '—'}{o.consumer_document && <small>{fmtDocument(o.consumer_document)}</small>}</td><td title={o.items.map(i => `${i.quantity}x ${i.name}`).join('\n')}>{o.items.reduce((s, i) => s + i.quantity, 0)}</td><td>{METHOD[o.payment_method]}</td><td>{money(o.total)}</td>
          <td><span className={styles[o.status]}>{STATUS[o.status]}</span>{o.sale_number && <small>Venda nº {o.sale_number}</small>}</td>
          <td>{o.status === 'open' && <button type="button" className={styles.link} disabled={busy} onClick={() => { if (window.confirm(`Cancelar o pedido ${o.number}?`)) void run(() => selfServiceOrderCancel(o.id), `Pedido ${o.number} cancelado.`); }}>Cancelar</button>}</td></tr>)}
      </tbody></table></div> : <p className={styles.soft}>Os pedidos feitos nos totens aparecem aqui.</p>}
    </section>

    <section className={styles.block}>
      <header><div><h2>Totens</h2><p>No aparelho, abra <b>{typeof window === 'undefined' ? '' : window.location.host}/autoatendimento</b> e digite o código.</p></div></header>
      {code && <div className={styles.code} role="status"><span>Código de <b>{code.name}</b></span><strong>{code.code.slice(0, 4)}-{code.code.slice(4)}</strong><small>Vale 30 minutos e para um aparelho só.</small><button type="button" className={styles.link} onClick={() => setCode(null)}>Fechar</button></div>}
      {data.kiosks.length > 0 && <ul className={styles.kiosks}>{data.kiosks.map(k => <li key={k.id}><div><b>{k.name}</b><small>{k.branch} · {!k.active ? 'Desligado' : k.activated ? (k.last_seen_at ? `Ligado, visto ${new Date(k.last_seen_at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}` : 'Ligado') : k.waiting_code ? 'Esperando o código' : 'Não ativado'}</small></div>
        <button type="button" className={styles.link} disabled={busy} onClick={() => void kioskCode({ action: 'code', id: k.id }, k.name)}>{k.activated ? 'Trocar aparelho' : 'Gerar código'}</button>
        {k.active && <button type="button" className={styles.link} disabled={busy} onClick={() => { if (window.confirm(`Desligar o totem ${k.name}? Ele para de funcionar na hora.`)) void run(() => selfServiceKioskSave({ action: 'disable', id: k.id }), `Totem ${k.name} desligado.`); }}>Desligar</button>}</li>)}</ul>}
      <form className={styles.row} onSubmit={e => { e.preventDefault(); void kioskCode({ action: 'create', name }, name); }}><input value={name} maxLength={60} onChange={e => setName(e.target.value)} placeholder="Nome do totem. Ex.: Entrada" aria-label="Nome do totem" /><button className={styles.main} disabled={busy || !name.trim()}>Criar totem</button></form>
    </section>

    <section className={styles.block}>
      <header><div><h2>Produtos no totem</h2><p><b>{data.product_count}</b> {data.product_count === 1 ? 'produto liberado' : 'produtos liberados'}. Ligue aqui o que o cliente pode comprar. É a mesma marcação do cadastro de produtos.{data.blocked_count > 0 && ` ${data.blocked_count} marcado(s) não aparece(m) por precisar do operador: pesável, fracionado, com controle de idade ou grade.`}</p></div><Link href="/dashboard/produtos" prefetch={false} className={styles.link}>Abrir Produtos</Link></header>
      <ProductPicker explain={explain} onChanged={reload} />
    </section>

    <form className={styles.block} onSubmit={e => { e.preventDefault(); void run(() => selfServiceSettingsSave(form), 'Configurações salvas. Os totens atualizam em até um minuto.'); }}>
      <header><div><h2>Tela do cliente</h2><p>O autoatendimento não tem desconto, venda a prazo nem crédito da loja.</p></div></header>
      <div className={styles.columns}>
        <label>Nome da loja<input value={form.title} maxLength={60} onChange={e => set('title', e.target.value)} /></label>
        <label>Frase abaixo do nome<input value={form.welcome} maxLength={120} onChange={e => set('welcome', e.target.value)} /></label>
        <label>Aviso no fim do pedido<input value={form.finish_message} maxLength={160} onChange={e => set('finish_message', e.target.value)} /></label>
        <label>Apagar pedido sem uso após (segundos)<input type="number" min={30} max={600} value={form.idle_seconds} onChange={e => set('idle_seconds', Number(e.target.value))} /></label>
      </div>
      <div className={styles.checks}>
        <label><input type="checkbox" checked={form.ask_name} onChange={e => set('ask_name', e.target.checked)} />Perguntar o nome</label>
        <label><input type="checkbox" checked={form.ask_document} onChange={e => set('ask_document', e.target.checked)} />Oferecer CPF na nota</label>
        {data.available_methods.map(m => <label key={m.code}><input type="checkbox" checked={form.methods.includes(m.code)} onChange={e => set('methods', e.target.checked ? [...form.methods, m.code] : form.methods.filter(x => x !== m.code))} />{m.name}</label>)}
      </div>
      <button className={styles.main} disabled={busy}>Salvar</button>
    </form>
  </div>;
}
