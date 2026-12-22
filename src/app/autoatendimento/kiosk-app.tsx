'use client';
/* eslint-disable @next/next/no-img-element -- fotos vêm do cadastro e ficam guardadas pelo service worker */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SaleIcon } from '../dashboard/[...slug]/sale-icons';
import { DocumentPad, NumberPad, padDigits, padNumber, photoOf } from '../totem/number-pad';
import { api, kvDelete, kvGet, kvSet, newId, registerTotemWorker } from '@/lib/totem/store';
import { fmtDocument } from '@/lib/br-document';
import { filterProducts, findByCode, money, plain, num, round2, SELF_SERVICE_METHODS, type TotemProduct } from '@/lib/totem/rules';
import { buildTicket, splitAmounts, TICKET_MM, ticketHeight, type SplitPayment, type Ticket } from '@/lib/totem/ticket';
import { buildShelves, imagePath, KIOSK_VERSION, type Shelf, type TotemCategory } from '@/lib/totem/self-service';
import styles from '../totem/totem.module.css';
import { ART } from './art';
import own from './kiosk.module.css';

type Settings = { title: string; welcome: string; finish_message: string; ask_name: boolean; ask_document: boolean; idle_seconds: number; theme: string; show_logo: boolean; logo_id: string | null; show_categories: boolean; show_promotions: boolean; print_ticket: boolean; allow_anonymous: boolean };
type Store = { products: TotemProduct[]; methods: { code: string; name: string }[]; settings: Settings; kiosk: string; categories?: TotemCategory[]; hasPin?: boolean; /** Quantas formas o banco aceita no mesmo pedido. Zero: não divide. */ splitMax?: number; /** O totem finaliza a venda no próprio caixa. Falso: banco antigo, paga no balcão. */ direct?: boolean; /** Vende com NFC-e. */ fiscal?: boolean };
/** A nota da venda: sendo emitida, autorizada ou deixada para o lojista resolver. */
type Note = { state: 'sending' | 'ok' | 'pending'; document?: string; qr?: string };
type View = 'main' | 'products' | 'confirm' | 'split' | 'leave' | 'done';
type Hit = { product?: TotemProduct; text: string; at: number };
type State = 'loading' | 'activate' | 'closed' | 'till' | 'blocked' | 'offline' | 'ready';
const SAVED = 'kiosk';
const REFRESH = 60_000;
const HIT_MS = 4000;
const TAGLINE = 'Tecnologia a serviço de você!';
/** Leitor de código de barras digita como teclado, muito mais rápido que uma pessoa. */
const SCAN_GAP_MS = 120;
/** Segurar o logo por este tempo abre o menu de serviço, protegido por senha. */
const HOLD_MS = 2500;
const ALL = '*';
const DEFAULTS: Settings = { title: '', welcome: 'Toque para começar seu pedido', finish_message: 'Leve este número ao caixa para pagar e retirar.', ask_name: true, ask_document: true, idle_seconds: 90, theme: 'verde', show_logo: true, logo_id: null, show_categories: true, show_promotions: true, print_ticket: true, allow_anonymous: true };
/** Mostrado por trás do pedido de código, antes de o aparelho ser ativado. */
const DEMO: Store = { products: [], methods: [{ code: 'pix', name: 'PIX' }, { code: 'credit_card', name: 'Cartão' }], settings: { ...DEFAULTS, title: 'Sua loja' }, kiosk: '' };
/** A SEFAZ responde em até 30 segundos; depois disso a nota fica pendente no módulo. */
const NOTE_MS = 50_000;
const THANKS = 'Obrigado pela compra!';
const ORDER_ERRORS: Record<string, string> = {
  offline: 'Estamos sem conexão. Seu carrinho continua aqui: tente de novo em instantes ou vá ao caixa.',
  server_unavailable: 'O sistema não respondeu. Seu carrinho continua aqui: tente de novo em instantes ou vá ao caixa.',
  payment_method_not_allowed: 'Esta forma de pagamento não está disponível. Escolha outra.',
  invalid_consumer_document: 'Confira o CPF informado.',
  consumer_document_required: 'Informe o CPF para concluir o pedido.',
  payments_total_changed: 'O preço de um produto mudou. Divida o pagamento de novo.',
  invalid_payments: 'Divida o pagamento de novo.',
  nfce_consumer_document_required: 'Compras a partir de R$ 10.000,00 precisam do CPF na nota.',
  nfce_amount_requires_nfe: 'Este valor não pode ser vendido aqui. Por favor, vá ao caixa.',
  kiosk_sale_failed: 'Não foi possível finalizar a compra. Nada foi gravado: tente de novo ou chame um atendente.',
  too_many_orders: 'Muitas compras seguidas neste totem. Aguarde um pouco ou vá ao caixa.',
};

export function KioskApp({ version = '' }: { version?: string }) {
  const [state, setState] = useState<State>('loading');
  const [store, setStore] = useState<Store | null>(null);
  const [view, setView] = useState<View>('main');
  const [hit, setHit] = useState<Hit | null>(null);
  const [cardOpen, setCardOpen] = useState(false);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');
  const [name, setName] = useState('');
  const [documentDigits, setDocumentDigits] = useState('');
  const [askDoc, setAskDoc] = useState(false);
  const [method, setMethod] = useState('');
  const [split, setSplit] = useState<{ total: number; parts: SplitPayment[] } | null>(null);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState<Ticket | null>(null);
  const [note, setNote] = useState<Note | null>(null);
  const [warn, setWarn] = useState(false);
  const [service, setService] = useState(false);
  const hold = useRef(0);
  const orders = useRef<{ reiniciar?: string; atualizar?: string } | null>(null);
  const renewed = useRef(false);
  const requestId = useRef('');
  const has = useRef(false);
  const stale = useRef(false);
  const typed = useRef({ text: '', at: 0 });
  const onScan = useRef<(code: string) => void>(() => {});

  const load = useCallback(async () => {
    const products: TotemProduct[] = []; let after = ''; let head: Record<string, unknown> | null = null;
    for (let page = 0; page < 100; page++) {
      const r = await api(`/api/autoatendimento/catalogo${after ? `?depois=${after}` : `?v=${KIOSK_VERSION}${renewed.current ? '' : '&renovar=1'}`}`);
      if (!after && r.comandos) {
        // Vale só o comando dado depois que esta página abriu.
        const sent = r.comandos as { reiniciar?: string; atualizar?: string }; const known = orders.current;
        orders.current = sent;
        if (known && known.reiniciar !== sent.reiniciar) { window.location.reload(); return; }
        if (known && known.atualizar !== sent.atualizar) stale.current = true;
      }
      if (!r.ok) {
        if (r.error === 'kiosk_not_found') { has.current = false; setStore(null); void kvDelete(SAVED).catch(() => {}); setState('activate'); }
        else if (r.error === 'kiosk_blocked') setState('blocked');
        else if (r.error === 'module_disabled' || r.error === 'migration_missing') setState('closed');
        else if (!has.current) setState('offline');
        return;
      }
      if (!after && r.direct === true && r.cash_open !== true) { setState('till'); return; }
      head ??= r;
      products.push(...((r.data as Record<string, unknown>[]) ?? []).map(p => ({ ...(p as unknown as TotemProduct), price: num(p.price), stock: num(p.stock) })));
      after = String(r.next ?? '');
      if (!after) break;
    }
    const next: Store = {
      products: products.filter(p => p.price > 0).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
      methods: ((head?.methods as Store['methods']) ?? []).filter(m => SELF_SERVICE_METHODS.has(m.code)),
      settings: { ...DEFAULTS, ...((head?.settings as Partial<Settings>) ?? {}) }, kiosk: String(head?.kiosk ?? ''),
      categories: (head?.categories as TotemCategory[]) ?? [], hasPin: head?.has_pin === true, splitMax: num(head?.split_max) || (head?.split === true ? 2 : 0), direct: head?.direct === true, fiscal: head?.fiscal === true,
    };
    stale.current ||= Boolean(version && head?.versao && head.versao !== version);
    renewed.current = true;
    has.current = true; setStore(next); setState('ready');
    void kvSet(SAVED, next).catch(() => {});
  }, [version]);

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
    setView('main'); setHit(null); setCardOpen(false); setCart({}); setCategory(''); setSearch(''); setName(''); setDocumentDigits(''); setAskDoc(false); setMethod(''); setSplit(null); setError(''); setDone(null); setNote(null); setWarn(false); setService(false); requestId.current = '';
  }, []);

  const products = useMemo(() => store?.products ?? [], [store]);
  const promotions = store?.settings.show_promotions ?? true;
  const shelves = useMemo(() => buildShelves(products, store?.categories ?? [], promotions), [products, store, promotions]);
  const shelf = shelves.find(s => s.id === category);
  // Pesquisando, procura em tudo, em qualquer categoria.
  const found = useMemo(() => filterProducts(search || !shelf ? products : shelf.products, search, ''), [products, shelf, search]);
  const showShelves = !search && category !== ALL && !shelf;
  const lines = products.filter(p => cart[p.id] > 0).map(p => ({ p, quantity: cart[p.id] }));
  const total = round2(lines.reduce((s, l) => s + round2(l.quantity * l.p.price), 0));
  // Mudou o total, a divisão anterior deixa de valer.
  const both = split?.total === total ? split.parts : null;
  const count = lines.reduce((s, l) => s + l.quantity, 0);

  // Sem toque por um tempo, apaga o pedido e os dados do cliente: o próximo não vê nada do anterior.
  const inUse = service || view !== 'main' || count > 0 || Boolean(method) || cardOpen;
  const issuing = note?.state === 'sending';
  const idleFor = (store?.settings.idle_seconds ?? 90) * 1000;
  // O totem fica aberto o dia todo: quando sai versão nova, recarrega assim que ninguém está usando.
  useEffect(() => { if (store && !inUse && !sending && stale.current) window.location.reload(); }, [store, inUse, sending]);

  useEffect(() => {
    if (sending || issuing || !inUse) return;
    let last = Date.now();
    const limit = view === 'done' ? 20_000 : idleFor;
    const touch = () => { last = Date.now(); setWarn(false); };
    const timer = window.setInterval(() => {
      const quiet = Date.now() - last;
      if (quiet > limit) reset(); else if (view !== 'done' && quiet > limit - 15_000) setWarn(true);
    }, 1000);
    window.addEventListener('pointerdown', touch); window.addEventListener('keydown', touch);
    return () => { window.clearInterval(timer); window.removeEventListener('pointerdown', touch); window.removeEventListener('keydown', touch); };
  }, [view, inUse, sending, issuing, idleFor, reset]);

  function scanned(code: string) {
    const p = findByCode(products, code);
    if (!p) { setHit({ text: 'Produto não encontrado. Procure em Categorias ou chame um atendente.', at: Date.now() }); return; }
    const left = Math.floor(p.stock); const has = cart[p.id] ?? 0;
    if (has >= Math.min(left, 99)) { setHit({ product: p, text: left < 1 ? 'Produto sem estoque no momento' : `Só temos ${left} no estoque`, at: Date.now() }); return; }
    change(p, 1);
    setHit({ product: p, text: 'Adicionado ao carrinho', at: Date.now() });
    if (view === 'products') setView('main');
  }
  useEffect(() => { onScan.current = scanned; });

  const listening = state === 'ready' && !sending && !askDoc && !warn && !service && (view === 'main' || view === 'products');
  useEffect(() => {
    if (!listening) return;
    typed.current = { text: '', at: 0 };
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.ctrlKey || e.altKey || e.metaKey) return;
      const now = Date.now(); const last = typed.current;
      const text = now - last.at > SCAN_GAP_MS ? '' : last.text;
      if (e.key === 'Enter' || e.key === 'Tab') {
        typed.current = { text: '', at: 0 };
        if (text.length < 3) return;
        // Sem isto, o Enter do leitor também apertaria o botão em foco.
        e.preventDefault(); e.stopPropagation();
        onScan.current(text);
      } else if (e.key.length === 1) typed.current = { text: (text + e.key).slice(0, 64), at: now };
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [listening]);

  useEffect(() => {
    if (!hit) return;
    const timer = window.setTimeout(() => setHit(null), HIT_MS);
    return () => window.clearTimeout(timer);
  }, [hit]);

  function finish() {
    if (!lines.length) { setError('Escaneie um produto para continuar.'); return; }
    if (split && !both) { setError('O total mudou. Divida o pagamento de novo.'); return; }
    if (!method && !both) { setError(cardOpen ? 'Escolha crédito ou débito.' : 'Escolha a forma de pagamento.'); return; }
    setError(''); setView('confirm');
  }

  function change(p: TotemProduct, by: number) {
    // Mudou o pedido: um reenvio não pode devolver o número do pedido anterior.
    requestId.current = ''; setError('');
    setCart(c => ({ ...c, [p.id]: Math.max(0, Math.min((c[p.id] ?? 0) + by, Math.floor(p.stock), 99)) }));
  }

  function ticketOf(r: Record<string, unknown>): Ticket {
    const sum = num(r.total); const label = (code: string) => store?.methods.find(m => m.code === code)?.name ?? code;
    // Vale o que o banco gravou; banco antigo não devolve os itens.
    const items = Array.isArray(r.items) ? (r.items as Record<string, unknown>[]).map(i => ({ name: String(i.name), quantity: num(i.quantity), price: num(i.price), total: num(i.total) }))
      : lines.map(l => ({ name: l.p.name, quantity: l.quantity, price: l.p.price, total: round2(l.quantity * l.p.price) }));
    return {
      number: num(r.sale_number) || num(r.number), sale: num(r.sale_number) > 0, total: sum, items, title: store?.settings.title || store?.kiosk || 'Autoatendimento', kiosk: store?.kiosk, date: new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }),
      customer: name.trim(), document: documentDigits ? fmtDocument(documentDigits) : '', payments: (both ?? [{ method, amount: sum }]).map(p => ({ name: label(p.method), amount: p.amount })),
      message: farewell(store),
    };
  }

  /** A venda já está gravada: falhar aqui não a desfaz, só deixa a nota para o lojista emitir. */
  async function issue(id: string) {
    setNote({ state: 'sending' });
    const r = await api('/api/autoatendimento/nota', { id }, NOTE_MS);
    setNote(r.ok && r.document ? { state: 'ok', document: String(r.document), qr: String(r.qr ?? '') } : { state: 'pending' });
  }

  async function send() {
    if ((!method && !both) || sending || !lines.length) return;
    setSending(true); setError('');
    requestId.current ||= newId();
    const r = await api('/api/autoatendimento/pedido', { id: requestId.current, items: lines.map(l => ({ product_id: l.p.id, quantity: l.quantity })), payment_method: both?.[0].method ?? method, ...(both ? { payments: both } : {}), customer_name: name.trim(), consumer_document: documentDigits });
    setSending(false);
    if (r.ok) { setDone(ticketOf(r)); setView('done'); void load(); if (r.fiscal === true) void issue(requestId.current); return; }
    if (r.error === 'kiosk_not_found' || r.error === 'module_disabled' || r.error === 'kiosk_blocked' || r.error === 'kiosk_cash_closed' || r.error === 'kiosk_series_missing') { reset(); void load(); return; }
    if (!r.retry) requestId.current = '';
    if (r.error === 'insufficient_stock' || r.error === 'product_unavailable') {
      const id = String(r.product_id ?? ''); const left = Math.floor(num(r.available));
      setCart(c => ({ ...c, [id]: left }));
      setError(left > 0 ? `${String(r.name ?? 'Um produto')}: só restam ${left}. Ajustamos a quantidade.` : `${String(r.name ?? 'Um produto')} acabou e saiu do pedido.`);
      setView('main'); void load(); return;
    }
    if (r.error === 'payments_total_changed' || r.error === 'invalid_payments') { setSplit(null); setError(ORDER_ERRORS[r.error]); setView('main'); void load(); return; }
    setError(ORDER_ERRORS[String(r.error)] ?? 'Não foi possível concluir. Tente de novo ou vá ao caixa.');
  }

  const direct = store?.direct === true;
  const printing = view === 'done' && Boolean(done) && Boolean(store?.settings.print_ticket) && (!note || note.state === 'pending');
  useEffect(() => { if (printing) window.print(); }, [printing]);

  const root = `${styles.root} ${own.kiosk}`;
  const activating = state === 'activate';
  const shown = activating ? DEMO : store;
  if (!shown || (state !== 'ready' && !activating)) return <main className={root} data-theme={store?.settings.theme} data-thor-feedback-ui="true"><div className={styles.center}>
    <b className={styles.bolt}>ϟ</b>
    <h1>{state === 'loading' ? 'Preparando...' : state === 'blocked' ? 'Totem em pausa' : 'Autoatendimento fechado'}</h1>
    {state !== 'loading' && <p>{state === 'offline' ? 'Sem conexão no momento. Por favor, vá ao caixa.' : 'Por favor, vá ao caixa.'}</p>}
  </div></main>;

  const { settings, methods } = shown;
  if (view === 'done' && done) return <main className={root} data-theme={store?.settings.theme} data-thor-feedback-ui="true"><div className={styles.center} role="status">
    <p className={own.lead}>{done.sale ? 'Compra finalizada. Venda número' : 'Seu pedido é o número'}</p><strong className={`${own.ticket} ${note ? own.small : ''}`}>{done.number}</strong>
    <p className={styles.bigSum}>{money(done.total)}</p>
    <h1>{done.message}</h1>
    {(done.sale || done.payments.length > 1) && <p className={own.lead}>{done.payments.map(p => `${p.name} ${money(p.amount)}`).join(' + ')}</p>}
    {note && <div className={own.note}>{note.state === 'sending' ? <p className={own.lead}>Emitindo a nota fiscal...</p> : note.state === 'pending' ? <p className={own.lead}>Sua compra está registrada, mas a nota fiscal ainda não saiu. Peça a nota a um atendente.</p>
      : <>{note.qr && <img src={note.qr} alt="QR Code da nota fiscal" />}<p className={own.lead}>Nota fiscal emitida.{note.qr && ' Aponte a câmera do celular para ver.'}</p></>}</div>}
    {settings.print_ticket && note?.state === 'ok' && <Danfe document={note.document!} />}
    {settings.print_ticket && (!note || note.state === 'pending') && <><Slip ticket={done} /><button type="button" className={styles.soft} onClick={() => window.print()}>Imprimir de novo</button></>}
    <button type="button" className={styles.go} disabled={issuing} onClick={reset}>Concluir</button>
  </div></main>;

  const accepts = (code: string) => methods.some(m => m.code === code);
  const cards = methods.filter(m => m.code === 'credit_card' || m.code === 'debit_card');
  const horti = shelves.some(s => /hort|frut|verdur|legum|feira/.test(plain(s.name)));
  const needDocument = !settings.allow_anonymous;
  const tagline = settings.welcome && settings.welcome !== DEFAULTS.welcome ? settings.welcome : TAGLINE;
  const label = (code: string) => methods.find(m => m.code === code)?.name ?? code;
  const maxParts = Math.min(shown.splitMax ?? 0, methods.length);
  const parts = both?.map(p => `${label(p.method)} ${money(p.amount)}`).join(' + ');
  const pick = (code: string) => { setSplit(null); setMethod(code); setCardOpen(false); setError(''); };
  const pickCard = () => { setSplit(null); setError(''); if (cards.length === 1) setMethod(cards[0].code); else { setCardOpen(true); setMethod(''); } };
  const showKinds = cards.length > 1 && cardOpen;
  const cardLabel = cards.length > 1 && !cardOpen && method === 'credit_card' ? 'Crédito' : cards.length > 1 && !cardOpen && method === 'debit_card' ? 'Débito' : 'Cartão';
  const openProducts = (group: string) => { setCategory(group); setSearch(''); setError(''); setView('products'); };
  const stepper = (p: TotemProduct, q: number) => <div className={own.steps}><button type="button" onClick={() => change(p, -1)} aria-label={`Tirar um ${p.name}`}>−</button><b>{q}</b><button type="button" disabled={q >= Math.min(Math.floor(p.stock), 99)} onClick={() => change(p, 1)} aria-label={`Mais um ${p.name}`}>+</button></div>;

  return <main className={root} data-theme={store?.settings.theme} data-thor-feedback-ui="true">
    <header className={own.top} inert={activating}>
      <div className={own.ident} onPointerDown={() => { window.clearTimeout(hold.current); if (shown.hasPin) hold.current = window.setTimeout(() => setService(true), HOLD_MS); }} onPointerUp={() => window.clearTimeout(hold.current)} onPointerLeave={() => window.clearTimeout(hold.current)} onContextMenu={e => e.preventDefault()}>{settings.show_logo && <img src={settings.logo_id ? imagePath(settings.logo_id, true) : ART.logo} alt="" draggable={false} />}<div><h1>{settings.title || shown.kiosk || 'Autoatendimento'}</h1><p>{tagline}</p></div></div>
      <button type="button" className={own.home} disabled={sending} onClick={() => inUse ? setView('leave') : reset()}><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2 1 12h3v9h6v-6h4v6h6v-9h3L19 8.4V4h-3v1.6Z" /></svg>Início</button>
    </header>

    <div className={own.stage} inert={activating}>
      <section className={own.leftSide} aria-label="Leitor de produtos">
        <div className={own.scan}>
          <img className={own.scene} src={ART.scene} alt="" />
          <span className={own.disc}><img src={ART.bars} alt="" /></span>
          <h2>Aponte o código de barras do produto</h2>
          <p className={own.sub}>O produto será identificado automaticamente</p>
          <div role="status" style={{ display: 'contents' }}>{hit && <div key={hit.at} className={`${own.hit} ${hit.text === 'Adicionado ao carrinho' ? '' : own.miss}`}>
            {hit.product && <span>{photoOf(hit.product, true) ? <img src={photoOf(hit.product, true)} alt="" onError={e => { e.currentTarget.style.display = 'none'; }} /> : null}<SaleIcon.box size={40} /></span>}
            <div><small>{hit.text}</small>{hit.product && <><b>{hit.product.name}</b><strong>{money(hit.product.price)}</strong></>}</div>
          </div>}</div>
          {!hit && <div className={own.art} />}
        </div>
        {settings.show_categories && <div className={own.horti}>
          <img src={ART.leaf} alt="" />
          <div><h3>{horti ? 'Hortifrute' : 'Produtos'}</h3><p>Selecione a categoria para ver os produtos</p></div>
          <button type="button" className={own.catsBtn} onClick={() => openProducts('')}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" aria-hidden="true"><path d="M8 4h16M8 12h16M8 20h16M0 4h4M0 12h4M0 20h4" /></svg>Categorias<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 3 8 9-8 9" /></svg></button>
        </div>}
      </section>

      <div className={own.rightSide}>
        <section className={`${own.box} ${own.cartBox}`} aria-label="Seu Carrinho">
          <header className={own.boxTop}><img src={ART.cart} alt="" /><h2>Seu Carrinho</h2></header>
          {lines.length ? <ul className={own.rows}>{lines.map(l => <li key={l.p.id}><div><b>{l.p.name}</b><span>{money(l.p.price)}</span></div>{stepper(l.p, l.quantity)}<strong>{money(round2(l.quantity * l.p.price))}</strong></li>)}</ul>
            : <div className={own.void}><p>Nenhum produto adicionado ainda.<br />Escaneie um produto para continuar.</p><img src={ART.empty} alt="" /></div>}
          <div className={own.sumRow}><span>Total:</span><b>{money(total)}</b></div>
        </section>
        <section className={`${own.box} ${own.payBox}`} aria-label="Forma de pagamento">
          <header className={own.boxTop}><h2>Escolha a forma de pagamento</h2></header>
          {methods.length > 0 && <div className={`${own.wayRow} ${accepts('cash') && accepts('pix') && cards.length ? own.three : ''}`}>
            {accepts('pix') && <button type="button" className={`${own.pix} ${method === 'pix' ? own.on : ''}`} aria-pressed={method === 'pix'} onClick={() => pick('pix')}><img src={ART.pix} alt="Pix" /></button>}
            {cards.length > 0 && <button type="button" className={`${own.plastic} ${showKinds || cards.some(c => c.code === method) ? own.on : ''}`} aria-pressed={cards.some(c => c.code === method)} onClick={pickCard}><img src={ART.card} alt="" />{cardLabel}</button>}
            {showKinds && cards.map(c => <button key={c.code} type="button" className={`${own.kind} ${method === c.code ? own.on : ''}`} aria-pressed={method === c.code} onClick={() => pick(c.code)}>{c.code === 'credit_card' ? 'Crédito' : 'Débito'}</button>)}
            {accepts('cash') && <button type="button" className={`${own.cash} ${method === 'cash' ? own.on : ''}`} aria-pressed={method === 'cash'} onClick={() => pick('cash')}>Dinheiro</button>}
            {(shown.splitMax ?? 0) > 1 && methods.length > 1 && <button type="button" className={`${own.duo} ${both ? own.on : ''}`} aria-pressed={Boolean(both)} onClick={() => { if (total < 0.02) { setError('Escaneie um produto para continuar.'); return; } setError(''); setView('split'); }}>{parts ?? `Dividir em ${maxParts > 2 ? '2 ou 3' : '2'} formas`}</button>}
          </div>}
          {!methods.length && <p className={own.tell}>Nenhuma forma de pagamento disponível. Por favor, vá ao caixa.</p>}
          {error && view === 'main' && <p className={own.tell} role="alert">{error}</p>}
          <button type="button" className={own.end} disabled={!methods.length} onClick={finish}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#fff" /><path d="m6.5 12.5 3.8 3.8 7.4-8" fill="none" stroke="var(--b2)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>Finalizar Pagamento</button>
        </section>
      </div>
    </div>

    {activating && <div className={styles.veil}><section className={styles.panel} role="dialog" aria-modal="true" aria-label="Ativar este totem"><Activate onDone={() => { setState('loading'); void load(); }} /></section></div>}
    {view === 'products' && <section className={own.sheet} role="dialog" aria-modal="true" aria-label="Produtos">
      <header><h2>{search ? 'Pesquisa' : shelf?.name ?? (category === ALL ? 'Todos os produtos' : 'Categorias')}</h2><button type="button" onClick={() => { if (search || shelf || category === ALL) { setSearch(''); setCategory(''); } else setView('main'); }}>Voltar</button></header>
      <div className={own.page}><section className={styles.shop} aria-label="Lista de produtos">
        <label className={styles.find}><SaleIcon.search size={24} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Procurar produto" aria-label="Procurar produto" autoComplete="off" />{search && <button type="button" onClick={() => setSearch('')} aria-label="Limpar pesquisa">×</button>}</label>
        {showShelves ? <div className={own.shelves}>
          {shelves.map(s => <ShelfButton key={s.id} shelf={s} onOpen={() => setCategory(s.id)} />)}
          {products.length > 0 && <button type="button" className={`${own.shelf} ${own.every}`} onClick={() => setCategory(ALL)}><b>Ver todos</b><small>{products.length} {products.length === 1 ? 'produto' : 'produtos'}</small></button>}
        </div> : <div className={styles.tiles}>{found.map(p => { const q = cart[p.id] ?? 0; const src = photoOf(p, true); return <div key={p.id} className={`${own.slot} ${q ? own.chosen : ''}`}>
          <button type="button" className={styles.tile} disabled={p.stock < 1 || q >= Math.min(Math.floor(p.stock), 99)} onClick={() => change(p, 1)} aria-label={`Adicionar ${p.name}, ${money(p.price)}`}>
            <span className={styles.photo}>{src ? <img src={src} alt="" loading="lazy" onError={e => { e.currentTarget.style.display = 'none'; }} /> : null}<SaleIcon.box size={34} /></span>
            <b>{p.name}</b><strong>{money(p.price)}</strong>{p.stock < 1 && <em>Esgotado</em>}
          </button>
          {q > 0 && stepper(p, q)}
        </div>; })}</div>}
        {(showShelves ? !shelves.length : !found.length) && <p className={styles.none}>{products.length ? 'Nenhum produto encontrado.' : 'Nenhum produto disponível no momento.'}</p>}
      </section></div>
      <footer className={own.foot}><p><span>{count} {count === 1 ? 'item' : 'itens'}</span><b>{money(total)}</b></p><button type="button" className={styles.go} onClick={() => setView('main')}>Ver carrinho</button></footer>
    </section>}

    {view === 'confirm' && <div className={styles.veil} role="presentation"><section className={styles.panel} role="dialog" aria-modal="true" aria-label={direct ? 'Finalizar compra' : 'Confirmar pedido'}>
      <header><h2>{direct ? 'Finalizar compra' : 'Confirmar pedido'}</h2><button type="button" disabled={sending} onClick={() => { setError(''); setView('main'); }} aria-label="Fechar">×</button></header>
      <p className={own.recap}><span>{count} {count === 1 ? 'item' : 'itens'} • {parts ?? label(method)}</span><b>{money(total)}</b></p>
      {settings.ask_name && <label className={own.name}>Seu nome (opcional)<input value={name} maxLength={60} onChange={e => setName(e.target.value)} autoComplete="off" /></label>}
      {(settings.ask_document || needDocument) && <div className={own.doc}><span>CPF na nota ({needDocument ? 'obrigatório' : 'opcional'})<b>{documentDigits ? fmtDocument(documentDigits) : 'Não informado'}</b></span><button type="button" className={styles.soft} onClick={() => documentDigits ? setDocumentDigits('') : setAskDoc(true)}>{documentDigits ? 'Remover' : 'Informar'}</button></div>}
      <p className={styles.hint}>{direct ? 'Faça o pagamento e toque em Finalizar compra.' : 'Você recebe um número e paga no caixa.'}</p>
      {error && <p className={styles.bad} role="alert">{error}</p>}
      <button type="button" className={styles.go} disabled={sending || (needDocument && !documentDigits)} onClick={() => void send()}>{direct ? sending ? 'Finalizando...' : 'Finalizar compra' : sending ? 'Enviando...' : 'Confirmar'}</button>
    </section></div>}
    {view === 'split' && <SplitPay methods={methods} max={maxParts} total={total} parts={both} onClose={() => setView('main')} onDone={next => { setMethod(''); setCardOpen(false); setSplit({ total, parts: next }); setView('main'); }} />}
    {view === 'leave' && <div className={styles.veil} role="presentation"><section className={styles.panel} role="alertdialog" aria-modal="true" aria-label="Voltar ao início?"><h2>Voltar ao início?</h2><p className={styles.hint}>Seu carrinho será esvaziado.</p><div className={styles.rowBtns}><button type="button" className={styles.soft} onClick={() => setView('main')}>Continuar comprando</button><button type="button" className={styles.danger} onClick={reset}>Esvaziar e voltar</button></div></section></div>}
    {askDoc && <div className={styles.veil} role="presentation"><section className={styles.panel} role="dialog" aria-modal="true" aria-label="CPF na nota"><header><h2>CPF na nota</h2><button type="button" onClick={() => setAskDoc(false)} aria-label="Fechar">×</button></header><DocumentPad label="Confirmar" onDone={d => { setDocumentDigits(d); setAskDoc(false); }} /></section></div>}
    {service && <Service onClose={() => setService(false)} />}
    {warn && <div className={styles.veil} role="presentation"><section className={styles.panel} role="alertdialog" aria-modal="true" aria-label="Ainda está aí?"><h2>Ainda está aí?</h2><p className={styles.hint}>Seu carrinho será esvaziado em alguns segundos.</p><button type="button" className={styles.go} onClick={() => setWarn(false)}>Continuar comprando</button></section></div>}
  </main>;
}

/** Texto do fim da compra. Com a venda direta, o texto antigo que manda ao caixa não vale mais. */
function farewell(store: Store | null) {
  const text = store?.settings.finish_message || (store?.direct ? THANKS : DEFAULTS.finish_message);
  return store?.direct && text === DEFAULTS.finish_message ? THANKS : text;
}

/** Comprovante de 44 colunas. Só aparece no papel, do tamanho exato do texto, para o rolo não sobrar. */
function Slip({ ticket }: { ticket: Ticket }) {
  const { head, body } = buildTicket(ticket);
  return <div className={own.slip} style={{ fontSize: `${TICKET_MM.font}mm`, lineHeight: `${TICKET_MM.line}mm`, padding: `${TICKET_MM.margin}mm` }}>
    <style>{`@page { size: ${TICKET_MM.page}mm ${ticketHeight(head.length + body.length)}mm; margin: 0; } @media print { html, body { min-height: 0 !important; background: #fff !important; } }`}</style>
    <pre>{head.join('\n')}</pre><strong style={{ fontSize: `${TICKET_MM.big * .8}mm`, lineHeight: `${TICKET_MM.big}mm` }}>{ticket.number}</strong><pre>{body.join('\n')}</pre>
  </div>;
}

/** Imprime o DANFE por um quadro escondido, para a tela da venda continuar no lugar. */
function Danfe({ document: id }: { document: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const print = () => { const page = frame.current?.contentWindow; if (page?.document.querySelector('table')) { page.focus(); page.print(); } };
  return <><iframe ref={frame} className={own.danfe} title="Nota fiscal" aria-hidden="true" tabIndex={-1} src={`/api/autoatendimento/nota?id=${id}`} onLoad={print} /><button type="button" className={styles.soft} onClick={print}>Imprimir de novo</button></>;
}

/** O cliente marca as formas e digita o valor de cada uma. A que ele não digitou fica com o que falta. */
function SplitPay({ methods, max, total, parts, onClose, onDone }: { methods: Store['methods']; max: number; total: number; parts: SplitPayment[] | null; onClose: () => void; onDone: (parts: SplitPayment[]) => void }) {
  const [rows, setRows] = useState<{ method: string; digits: string | null }[]>(() => {
    if (parts) return parts.map(p => ({ method: p.method, digits: padDigits('money', p.amount) }));
    const first = methods.find(m => m.code === 'pix') ?? methods[0];
    const others = methods.filter(m => m !== first);
    return [first, others.find(m => m.code === 'credit_card' || m.code === 'debit_card') ?? others[0]].map(m => ({ method: m.code, digits: null }));
  });
  const [active, setActive] = useState(0);
  const [fills, setFills] = useState(0);
  const typed = (list: typeof rows) => list.map(r => r.digits === null ? null : padNumber('money', r.digits));
  const { amounts, left, ok } = splitAmounts(total, typed(rows));
  const label = (code: string) => methods.find(m => m.code === code)?.name ?? code;
  const current = rows[active];
  const write = (digits: string | null) => setRows(list => list.map((r, i) => i === active ? { ...r, digits } : r));
  function toggle(code: string) {
    const at = rows.findIndex(r => r.method === code);
    let next = at >= 0 ? rows.filter((_, i) => i !== at) : [...rows, { method: code, digits: null }];
    // O que o cliente digitou fica, desde que ainda sobre valor para as outras formas.
    if (!splitAmounts(total, typed(next)).ok) next = at >= 0 ? next.map((r, i) => i === next.length - 1 ? { ...r, digits: null } : r) : next.map(r => ({ ...r, digits: null }));
    setRows(next); setActive(Math.max(at >= 0 ? 0 : next.length - 1, 0));
  }
  const confirm = () => { if (ok) onDone(rows.map((r, i) => ({ method: r.method, amount: amounts[i] }))); };
  const problem = rows.length < 2 ? 'Escolha pelo menos duas formas.' : left > 0 ? `Falta ${money(left)}.` : left < 0 ? `Passou ${money(-left)} do total.` : !ok ? 'Cada forma precisa de um valor.' : '';
  return <div className={styles.veil} role="presentation"><section className={styles.panel} role="dialog" aria-modal="true" aria-label="Dividir o pagamento">
    <header><h2>Dividir {money(total)}</h2><button type="button" onClick={onClose} aria-label="Fechar">×</button></header>
    <div className={own.half} role="group" aria-label="Formas de pagamento">
      <p>{max > 2 ? 'Escolha 2 ou 3 formas' : 'Escolha 2 formas'}</p>
      <div>{methods.map(m => { const on = rows.some(r => r.method === m.code); return <button key={m.code} type="button" className={on ? own.on : ''} aria-pressed={on} disabled={on ? rows.length === 1 : rows.length >= max} onClick={() => toggle(m.code)}>{m.name}</button>; })}</div>
    </div>
    <div className={own.half} role="group" aria-label="Valor de cada forma">
      <p>Toque em uma forma e digite o valor</p>
      <div className={own.parts}>{rows.map((r, i) => <button key={r.method} type="button" className={i === active ? own.on : ''} aria-pressed={i === active} onClick={() => setActive(i)}><span>{label(r.method)}</span><b>{money(amounts[i])}</b></button>)}</div>
    </div>
    <NumberPad key={`${current.method}${fills}`} fresh mode="money" digits={current.digits ?? padDigits('money', amounts[active])} onChange={write} onEnter={confirm} />
    {problem ? <div className={own.short}><p className={styles.bad} role="alert">{problem}</p>{left !== 0 && rows.length > 1 && <button type="button" className={styles.soft} onClick={() => { write(padDigits('money', Math.max(round2(amounts[active] + left), 0))); setFills(n => n + 1); }}>Acertar em {label(current.method)}</button>}</div>
      : <button type="button" className={styles.go} onClick={confirm}>Usar estas formas</button>}
  </section></div>;
}

/** Foto da categoria; sem ela, a de um produto de dentro; sem nenhuma, o desenho. */
function ShelfButton({ shelf, onOpen }: { shelf: Shelf<TotemProduct>; onOpen: () => void }) {
  const src = shelf.image_id ? imagePath(shelf.image_id, true) : shelf.products.map(p => photoOf(p, true)).find(Boolean) ?? '';
  return <button type="button" className={own.shelf} data-tone={shelf.color} onClick={onOpen}>
    <span><i aria-hidden="true">{shelf.icon}</i>{src && <img src={src} alt="" onError={e => { e.currentTarget.style.display = 'none'; }} />}</span>
    <b>{shelf.name}</b><small>{shelf.products.length} {shelf.products.length === 1 ? 'produto' : 'produtos'}</small>
  </button>;
}

/** Menu do lojista no próprio aparelho. */
function Service({ onClose }: { onClose: () => void }) {
  const [pin, setPin] = useState('');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function check() {
    if (busy || pin.length < 4) return;
    setBusy(true); setError('');
    const r = await api('/api/autoatendimento/desbloquear', { senha: pin });
    setBusy(false); setPin('');
    if (r.ok) setOpen(true);
    else setError(r.error === 'invalid_pin' ? 'Senha errada.' : r.error === 'pin_locked' ? 'Muitas tentativas. Aguarde cinco minutos.' : 'Não foi possível conferir a senha. Verifique a conexão.');
  }
  const full = () => { const go = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); void go.catch(() => {}); onClose(); };
  return <div className={styles.veil} role="presentation"><section className={styles.panel} role="dialog" aria-modal="true" aria-label="Menu de serviço">
    <header><h2>Menu de serviço</h2><button type="button" onClick={onClose} aria-label="Fechar">×</button></header>
    {open ? <><button type="button" className={styles.go} onClick={full}>Entrar ou sair da tela cheia</button><button type="button" className={styles.soft} onClick={() => window.location.reload()}>Recarregar o totem</button></>
      : <><p className={own.pin} aria-label="Senha digitada">{'•'.repeat(pin.length) || 'Digite a senha'}</p>{error && <p className={styles.bad} role="alert">{error}</p>}
        <NumberPad mode="doc" digits={pin} onChange={d => setPin(d.slice(0, 8))} onEnter={() => void check()} />
        <button type="button" className={styles.go} disabled={busy || pin.length < 4} onClick={() => void check()}>{busy ? 'Conferindo...' : 'Entrar'}</button></>}
  </section></div>;
}

function Activate({ onDone }: { onDone: () => void }) {
  // O link do módulo traz o código depois do #, que não vai para o servidor nem para os registros de acesso.
  const [linked] = useState(() => (/^#codigo=([A-Za-z0-9-]{8,9})$/.exec(window.location.hash)?.[1] ?? '').toUpperCase());
  const [code, setCode] = useState(linked);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(Boolean(linked));
  const activate = useCallback(async (value: string) => {
    const r = await api('/api/autoatendimento/ativar', { codigo: value });
    setBusy(false);
    if (r.ok) onDone();
    else setError(r.error === 'invalid_code' ? 'Código errado ou vencido. Gere outro em Autoatendimento, no Thor Gestão.' : r.error === 'module_disabled' ? 'O módulo Autoatendimento está desligado para esta empresa.' : r.error === 'migration_missing' ? 'O banco ainda não tem o Autoatendimento. Aplique a migração 20261226100000_totem_and_self_service.sql.' : 'Sem conexão. Tente de novo.');
  }, [onDone]);
  const tried = useRef(false);
  useEffect(() => {
    if (!linked || tried.current) return;
    tried.current = true;
    window.history.replaceState(null, '', window.location.pathname);
    void activate(linked);
  }, [linked, activate]);
  return <form className={styles.center} onSubmit={e => { e.preventDefault(); setBusy(true); setError(''); void activate(code); }}>
    <b className={styles.bolt}>ϟ</b><h1>Ativar este totem</h1><p>No Thor Gestão, abra Autoatendimento, crie um totem e digite aqui o código mostrado.</p>
    <input className={own.code} value={code} onChange={e => setCode(e.target.value.toUpperCase().slice(0, 9))} aria-label="Código de ativação" autoComplete="off" autoFocus spellCheck={false} />
    {error && <p className={styles.bad} role="alert">{error}</p>}
    <button className={styles.go} disabled={busy || code.replace(/[^A-Z0-9]/g, '').length < 8}>{busy ? 'Ativando...' : 'Ativar'}</button>
  </form>;
}
