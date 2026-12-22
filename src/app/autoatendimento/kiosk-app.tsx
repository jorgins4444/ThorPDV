'use client';
/* eslint-disable @next/next/no-img-element -- fotos vêm do cadastro e ficam guardadas pelo service worker */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PaymentGlyph, SaleIcon } from '../dashboard/[...slug]/sale-icons';
import { DocumentPad, photoOf } from '../totem/number-pad';
import { api, kvDelete, kvGet, kvSet, newId, registerTotemWorker } from '@/lib/totem/store';
import { fmtDocument } from '@/lib/br-document';
import { filterProducts, money, num, round2, SELF_SERVICE_METHODS, type TotemProduct } from '@/lib/totem/rules';
import styles from '../totem/totem.module.css';
import own from './kiosk.module.css';

type Settings = { title: string; welcome: string; finish_message: string; ask_name: boolean; ask_document: boolean; idle_seconds: number };
type Store = { products: TotemProduct[]; methods: { code: string; name: string }[]; settings: Settings; kiosk: string };
type Step = 'welcome' | 'shop' | 'review' | 'pay' | 'done';
type State = 'loading' | 'activate' | 'closed' | 'offline' | 'ready';
const SAVED = 'kiosk';
const REFRESH = 60_000;
const DEFAULTS: Settings = { title: '', welcome: 'Toque para começar seu pedido', finish_message: 'Leve este número ao caixa para pagar e retirar.', ask_name: true, ask_document: true, idle_seconds: 90 };
const ORDER_ERRORS: Record<string, string> = {
  offline: 'Estamos sem conexão. Seu pedido continua aqui: tente de novo em instantes ou vá ao caixa.',
  server_unavailable: 'O sistema não respondeu. Seu pedido continua aqui: tente de novo em instantes ou vá ao caixa.',
  payment_method_not_allowed: 'Esta forma de pagamento não está disponível. Escolha outra.',
  invalid_consumer_document: 'Confira o CPF informado.',
  too_many_orders: 'Muitos pedidos seguidos neste totem. Aguarde um pouco ou vá ao caixa.',
};

export function KioskApp() {
  const [state, setState] = useState<State>('loading');
  const [store, setStore] = useState<Store | null>(null);
  const [step, setStep] = useState<Step>('welcome');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');
  const [name, setName] = useState('');
  const [documentDigits, setDocumentDigits] = useState('');
  const [askDoc, setAskDoc] = useState(false);
  const [method, setMethod] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState<{ number: number; total: number } | null>(null);
  const [warn, setWarn] = useState(false);
  const requestId = useRef('');
  const has = useRef(false);

  const load = useCallback(async () => {
    const products: TotemProduct[] = []; let after = ''; let head: Record<string, unknown> | null = null;
    for (let page = 0; page < 100; page++) {
      const r = await api(`/api/autoatendimento/catalogo${after ? `?depois=${after}` : ''}`);
      if (!r.ok) {
        if (r.error === 'kiosk_not_found') { has.current = false; setStore(null); void kvDelete(SAVED).catch(() => {}); setState('activate'); }
        else if (r.error === 'module_disabled' || r.error === 'migration_missing') setState('closed');
        else if (!has.current) setState('offline');
        return;
      }
      head ??= r;
      products.push(...((r.data as Record<string, unknown>[]) ?? []).map(p => ({ ...(p as unknown as TotemProduct), price: num(p.price), stock: num(p.stock) })));
      after = String(r.next ?? '');
      if (!after) break;
    }
    const next: Store = {
      products: products.filter(p => p.price > 0).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
      methods: ((head?.methods as Store['methods']) ?? []).filter(m => SELF_SERVICE_METHODS.has(m.code)),
      settings: { ...DEFAULTS, ...((head?.settings as Partial<Settings>) ?? {}) }, kiosk: String(head?.kiosk ?? ''),
    };
    has.current = true; setStore(next); setState('ready');
    void kvSet(SAVED, next).catch(() => {});
  }, []);

  useEffect(() => {
    registerTotemWorker('/autoatendimento');
    void (async () => {
      const saved = await kvGet<Store>(SAVED).catch(() => undefined);
      if (saved) { has.current = true; setStore(saved); setState('ready'); }
      await load();
    })();
    const timer = window.setInterval(() => void load(), REFRESH);
    const wake = () => void load();
    window.addEventListener('online', wake);
    return () => { window.clearInterval(timer); window.removeEventListener('online', wake); };
  }, [load]);

  const reset = useCallback(() => {
    setStep('welcome'); setCart({}); setCategory(''); setSearch(''); setName(''); setDocumentDigits(''); setAskDoc(false); setMethod(''); setError(''); setDone(null); setWarn(false); requestId.current = '';
  }, []);

  // Sem toque por um tempo, apaga o pedido e os dados do cliente: o próximo não vê nada do anterior.
  const idleFor = (store?.settings.idle_seconds ?? 90) * 1000;
  useEffect(() => {
    if (step === 'welcome' || sending) return;
    let last = Date.now();
    const limit = step === 'done' ? 20_000 : idleFor;
    const touch = () => { last = Date.now(); setWarn(false); };
    const timer = window.setInterval(() => {
      const quiet = Date.now() - last;
      if (quiet > limit) reset(); else if (step !== 'done' && quiet > limit - 15_000) setWarn(true);
    }, 1000);
    window.addEventListener('pointerdown', touch); window.addEventListener('keydown', touch);
    return () => { window.clearInterval(timer); window.removeEventListener('pointerdown', touch); window.removeEventListener('keydown', touch); };
  }, [step, sending, idleFor, reset]);

  const products = useMemo(() => store?.products ?? [], [store]);
  const categories = useMemo(() => [...new Set(products.map(p => p.category ?? 'Outros'))].sort((a, b) => a.localeCompare(b, 'pt-BR')), [products]);
  const found = useMemo(() => filterProducts(products, search, category), [products, search, category]);
  const lines = products.filter(p => cart[p.id] > 0).map(p => ({ p, quantity: cart[p.id] }));
  const total = round2(lines.reduce((s, l) => s + round2(l.quantity * l.p.price), 0));
  const count = lines.reduce((s, l) => s + l.quantity, 0);

  function change(p: TotemProduct, by: number) {
    // Mudou o pedido: um reenvio não pode devolver o número do pedido anterior.
    requestId.current = ''; setError('');
    setCart(c => ({ ...c, [p.id]: Math.max(0, Math.min((c[p.id] ?? 0) + by, Math.floor(p.stock), 99)) }));
  }

  async function send() {
    if (!method || sending || !lines.length) return;
    setSending(true); setError('');
    requestId.current ||= newId();
    const r = await api('/api/autoatendimento/pedido', { id: requestId.current, items: lines.map(l => ({ product_id: l.p.id, quantity: l.quantity })), payment_method: method, customer_name: name.trim(), consumer_document: documentDigits });
    setSending(false);
    if (r.ok) { setDone({ number: num(r.number), total: num(r.total) }); setStep('done'); void load(); return; }
    if (r.error === 'kiosk_not_found' || r.error === 'module_disabled') { reset(); void load(); return; }
    if (!r.retry) requestId.current = '';
    if (r.error === 'insufficient_stock' || r.error === 'product_unavailable') {
      const id = String(r.product_id ?? ''); const left = Math.floor(num(r.available));
      setCart(c => ({ ...c, [id]: left }));
      setError(left > 0 ? `${String(r.name ?? 'Um produto')}: só restam ${left}. Ajustamos a quantidade.` : `${String(r.name ?? 'Um produto')} acabou e saiu do pedido.`);
      setStep('review'); void load(); return;
    }
    setError(ORDER_ERRORS[String(r.error)] ?? 'Não foi possível enviar o pedido. Tente de novo ou vá ao caixa.');
  }

  const root = `${styles.root} ${own.kiosk}`;
  if (state === 'activate') return <main className={root} data-thor-feedback-ui="true"><Activate onDone={() => { setState('loading'); void load(); }} /></main>;
  if (state !== 'ready' || !store) return <main className={root} data-thor-feedback-ui="true"><div className={styles.center}>
    <b className={styles.bolt}>ϟ</b>
    <h1>{state === 'loading' ? 'Preparando...' : 'Autoatendimento fechado'}</h1>
    {state !== 'loading' && <p>{state === 'offline' ? 'Sem conexão no momento. Por favor, faça seu pedido no caixa.' : 'Por favor, faça seu pedido no caixa.'}</p>}
  </div></main>;

  const { settings, methods } = store;
  if (step === 'welcome') return <main className={root} data-thor-feedback-ui="true"><button type="button" className={own.hello} onClick={() => setStep('shop')}>
    <h1>{settings.title || 'Bem-vindo'}</h1><span>{settings.welcome || DEFAULTS.welcome}</span><b>Começar</b><small>Você paga no caixa com o número do pedido.</small>
  </button></main>;

  if (step === 'done' && done) return <main className={root} data-thor-feedback-ui="true"><div className={styles.center} role="status">
    <p className={own.lead}>Seu pedido é o número</p><strong className={own.ticket}>{done.number}</strong>
    <p className={styles.bigSum}>{money(done.total)}</p>
    <h1>{settings.finish_message || DEFAULTS.finish_message}</h1>
    <button type="button" className={styles.go} onClick={reset}>Concluir</button>
  </div></main>;

  return <main className={root} data-thor-feedback-ui="true">
    <header className={styles.bar}>
      <div className={styles.brand}><span><strong>{settings.title || 'Autoatendimento'}</strong><small>{step === 'shop' ? 'Escolha os produtos' : step === 'review' ? 'Confira o pedido' : 'Como vai pagar no caixa'}</small></span></div>
      <button type="button" className={styles.barBtn} onClick={reset} disabled={sending}>Cancelar pedido</button>
    </header>

    {step === 'shop' && <div className={own.page}><section className={styles.shop} aria-label="Produtos">
      <label className={styles.find}><SaleIcon.search size={24} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Procurar produto" aria-label="Procurar produto" autoComplete="off" />{search && <button type="button" onClick={() => setSearch('')} aria-label="Limpar pesquisa">×</button>}</label>
      {categories.length > 1 && <nav className={styles.cats} aria-label="Grupos">{['', ...categories].map(c => <button key={c} type="button" className={category === c ? styles.on : ''} aria-pressed={category === c} onClick={() => setCategory(c)}>{c || 'Todos'}</button>)}</nav>}
      <div className={styles.tiles}>{found.map(p => { const q = cart[p.id] ?? 0; const src = photoOf(p, true); return <div key={p.id} className={`${own.slot} ${q ? own.chosen : ''}`}>
        <button type="button" className={styles.tile} disabled={p.stock < 1 || q >= Math.floor(p.stock)} onClick={() => change(p, 1)} aria-label={`Adicionar ${p.name}, ${money(p.price)}`}>
          <span className={styles.photo}>{src ? <img src={src} alt="" loading="lazy" onError={e => { e.currentTarget.style.display = 'none'; }} /> : null}<SaleIcon.box size={34} /></span>
          <b>{p.name}</b><strong>{money(p.price)}</strong>{p.stock < 1 && <em>Esgotado</em>}
        </button>
        {q > 0 && <div className={own.steps}><button type="button" onClick={() => change(p, -1)} aria-label={`Tirar um ${p.name}`}>−</button><b>{q}</b><button type="button" disabled={q >= Math.floor(p.stock)} onClick={() => change(p, 1)} aria-label={`Mais um ${p.name}`}>+</button></div>}
      </div>; })}</div>
      {!found.length && <p className={styles.none}>{products.length ? 'Nenhum produto encontrado.' : 'Nenhum produto disponível no momento.'}</p>}
    </section></div>}

    {step === 'review' && <div className={own.page}><section className={own.sheetPage}>
      {error && <p className={styles.bad} role="alert">{error}</p>}
      <ul className={styles.list}>{lines.map(l => <li key={l.p.id}><div><b>{l.p.name}</b><span>{money(l.p.price)}</span></div><div className={own.steps}><button type="button" onClick={() => change(l.p, -1)} aria-label={`Tirar um ${l.p.name}`}>−</button><b>{l.quantity}</b><button type="button" disabled={l.quantity >= Math.floor(l.p.stock)} onClick={() => change(l.p, 1)} aria-label={`Mais um ${l.p.name}`}>+</button></div><strong>{money(round2(l.quantity * l.p.price))}</strong></li>)}</ul>
      {!lines.length && <p className={styles.none}>Seu pedido está vazio.</p>}
    </section></div>}

    {step === 'pay' && <div className={own.page}><section className={own.sheetPage}>
      {settings.ask_name && <label className={own.name}>Seu nome (opcional)<input value={name} maxLength={60} onChange={e => setName(e.target.value)} autoComplete="off" /></label>}
      {settings.ask_document && <div className={own.doc}><span>CPF na nota (opcional)<b>{documentDigits ? fmtDocument(documentDigits) : 'Não informado'}</b></span><button type="button" className={styles.soft} onClick={() => documentDigits ? setDocumentDigits('') : setAskDoc(true)}>{documentDigits ? 'Remover' : 'Informar'}</button></div>}
      <h2>Como você vai pagar?</h2>
      <div className={styles.ways}>{methods.map(m => <button key={m.code} type="button" className={method === m.code ? styles.on : ''} aria-pressed={method === m.code} onClick={() => { setMethod(m.code); setError(''); }}><PaymentGlyph code={m.code} /><span>{m.name}</span></button>)}</div>
      {!methods.length && <p className={styles.bad}>Nenhuma forma de pagamento disponível. Por favor, vá ao caixa.</p>}
      {error && <p className={styles.bad} role="alert">{error}</p>}
    </section></div>}

    <footer className={own.foot}>
      {step !== 'shop' && <button type="button" className={styles.back} disabled={sending} onClick={() => { setError(''); setStep(step === 'pay' ? 'review' : 'shop'); }}>← Voltar</button>}
      <p><span>{count} {count === 1 ? 'item' : 'itens'}</span><b>{money(total)}</b></p>
      {step === 'pay' ? <button type="button" className={styles.go} disabled={!method || sending || !lines.length} onClick={() => void send()}>{sending ? 'Enviando...' : 'Fazer pedido'}</button>
        : <button type="button" className={styles.go} disabled={!lines.length} onClick={() => { setError(''); setStep(step === 'shop' ? 'review' : 'pay'); }}>Continuar</button>}
    </footer>

    {askDoc && <div className={styles.veil} role="presentation"><section className={styles.panel} role="dialog" aria-modal="true" aria-label="CPF na nota"><header><h2>CPF na nota</h2><button type="button" onClick={() => setAskDoc(false)} aria-label="Fechar">×</button></header><DocumentPad label="Confirmar" onDone={d => { setDocumentDigits(d); setAskDoc(false); }} /></section></div>}
    {warn && <div className={styles.veil} role="presentation"><section className={styles.panel} role="alertdialog" aria-modal="true" aria-label="Ainda está aí?"><h2>Ainda está aí?</h2><p className={styles.hint}>Seu pedido será apagado em alguns segundos.</p><button type="button" className={styles.go} onClick={() => setWarn(false)}>Continuar meu pedido</button></section></div>}
  </main>;
}

function Activate({ onDone }: { onDone: () => void }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function go(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError('');
    const r = await api('/api/autoatendimento/ativar', { codigo: code });
    setBusy(false);
    if (r.ok) onDone();
    else setError(r.error === 'invalid_code' ? 'Código errado ou vencido. Gere outro em Autoatendimento, no Thor Gestão.' : r.error === 'module_disabled' ? 'O módulo Autoatendimento está desligado para esta empresa.' : r.error === 'migration_missing' ? 'O banco ainda não tem o Autoatendimento. Aplique a migração 20261226100000_totem_and_self_service.sql.' : 'Sem conexão. Tente de novo.');
  }
  return <form className={styles.center} onSubmit={go}>
    <b className={styles.bolt}>ϟ</b><h1>Ativar este totem</h1><p>No Thor Gestão, abra Autoatendimento, crie um totem e digite aqui o código mostrado.</p>
    <input className={own.code} value={code} onChange={e => setCode(e.target.value.toUpperCase().slice(0, 9))} aria-label="Código de ativação" autoComplete="off" autoFocus spellCheck={false} />
    {error && <p className={styles.bad} role="alert">{error}</p>}
    <button className={styles.go} disabled={busy || code.replace(/[^A-Z0-9]/g, '').length < 8}>{busy ? 'Ativando...' : 'Ativar'}</button>
  </form>;
}
