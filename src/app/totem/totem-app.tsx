'use client';
/* eslint-disable @next/next/no-img-element -- fotos vêm do cadastro e ficam guardadas pelo service worker */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { logout } from '../dashboard/actions';
import { SaleIcon } from '../dashboard/[...slug]/sale-icons';
import { SaleCustomerPicker, SaleCustomerRegister, type CustomerSeed, type SaleCustomer } from '../dashboard/[...slug]/sale-customer';
import { SaleCashMovement, type CashMovementType } from '../dashboard/[...slug]/sale-cash-movement';
import { SaleCashOpen } from '../dashboard/[...slug]/sale-cash-open';
import { SaleUserCashControl } from '../dashboard/[...slug]/sale-user-cash-control';
import { build44, printText, SalePrintControl, type ReceiptData, type SaleDocumentModel } from '../dashboard/[...slug]/sale-print-control';
import studio from '../dashboard/[...slug]/sale-studio.module.css';
import { documentLabel, fmtDocument } from '@/lib/br-document';
import { nfceBlock } from '@/lib/nfce-rules';
import { newId } from '@/lib/totem/store';
import { availableStock, cashState, filterProducts, findByCode, money, num, qtyText, round2, saleErrorText, subtotalOf, type CartLine, type QueuedSale, type TotemProduct } from '@/lib/totem/rules';
import { Checkout, type CheckoutResult } from './checkout';
import { DocumentPad, NumberPad, padDigits, padNumber, padText, photoOf, type PadMode } from './number-pad';
import { useTotem, type SelfOrder } from './use-totem';
import styles from './totem.module.css';

type Sheet = { kind: 'menu' | 'queue' | 'orders' | 'customer' | 'pay' | 'discount' } | { kind: 'qty' | 'lineDiscount'; index: number } | { kind: 'done'; sale: QueuedSale; sent: boolean; number: string } | null;
type InstallEvent = Event & { prompt: () => Promise<unknown> };
const DRAFT = 'thor:totem:draft:v1';
const PAGE = 60;

function receiptOf(s: QueuedSale): ReceiptData {
  return { sale_id: s.saleId, number: s.saleNumber || 'a enviar', subtotal: s.subtotal, discount: s.discount, total: s.total, change: s.change, payment: s.payment, customer: s.customer || 'Consumidor não identificado', document: s.document,
    date: new Date(s.createdAt).toLocaleString('pt-BR'), items: s.lines.map(l => ({ name: l.name, sku: l.sku, quantity: l.quantity, price: l.price, discount: l.discount })) };
}

export function TotemApp() {
  const t = useTotem();
  const { snapshot, catalog, queue, orders } = t;
  const connected = t.online && !t.needLogin;
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [discount, setDiscount] = useState(0);
  const [customer, setCustomer] = useState<SaleCustomer | null>(null);
  const [order, setOrder] = useState<{ id: string; number: number; method: string; plan?: { method: string; amount: number }[] } | null>(null);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [payError, setPayError] = useState('');
  const [saving, setSaving] = useState(false);
  const [model, setModel] = useState<SaleDocumentModel>('nfce');
  const [seed, setSeed] = useState<CustomerSeed | null>(null);
  const [movement, setMovement] = useState<CashMovementType | null>(null);
  const [cashGate, setCashGate] = useState<{ state: 'none' | 'expired'; pay: boolean } | null>(null);
  const [cashPanel, setCashPanel] = useState(false);
  const [install, setInstall] = useState<InstallEvent | null>(null);
  const backToPay = useRef(false);

  const products = useMemo(() => catalog?.products ?? [], [catalog]);
  const categories = useMemo(() => [...new Set(products.map(p => p.category ?? 'Outros'))].sort((a, b) => a.localeCompare(b, 'pt-BR')), [products]);
  const found = useMemo(() => filterProducts(products, search, category), [products, search, category]);
  const mine = queue.filter(s => s.staffId === snapshot?.staffId);
  const waiting = queue.filter(s => s.status !== 'sent');
  const rejected = mine.filter(s => s.status === 'rejected');
  const subtotal = subtotalOf(cart);
  const total = round2(Math.max(subtotal - discount, 0));
  const count = cart.reduce((s, l) => s + (Number.isInteger(l.quantity) ? l.quantity : 1), 0);
  const cash = cashState(snapshot?.cash);

  // A venda em andamento sobrevive a fechar o app ou faltar energia.
  const draftReady = useRef(false);
  useEffect(() => {
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT) || 'null');
      if (Array.isArray(d?.cart) && d.cart.length) { setCart(d.cart); setDiscount(num(d.discount)); setCustomer(d.customer ?? null); setOrder(d.order ?? null); }
    } catch {}
    draftReady.current = true;
  }, []);
  useEffect(() => {
    if (!draftReady.current) return;
    try { if (cart.length) localStorage.setItem(DRAFT, JSON.stringify({ cart, discount, customer, order })); else localStorage.removeItem(DRAFT); } catch {}
  }, [cart, discount, customer, order]);

  useEffect(() => {
    const keep = (e: Event) => { e.preventDefault(); setInstall(e as InstallEvent); };
    window.addEventListener('beforeinstallprompt', keep);
    return () => window.removeEventListener('beforeinstallprompt', keep);
  }, []);
  useEffect(() => { if (!notice) return; const timer = window.setTimeout(() => setNotice(''), 5000); return () => window.clearTimeout(timer); }, [notice]);

  // Aberto sem internet, o app é o que estava guardado. Quando ela volta e não há venda aberta, pega a versão atual.
  const idle = !cart.length && !sheet && !saving && !seed && !movement && !cashGate && !cashPanel;
  useEffect(() => { if (t.bootedOffline && connected && idle && t.phase === 'ready' && !waiting.some(s => s.status === 'pending' && s.staffId === snapshot?.staffId)) window.location.reload(); }, [t.bootedOffline, connected, idle, t.phase, waiting, snapshot]);

  const leftOf = (p: TotemProduct) => availableStock(p, queue) - cart.filter(l => l.product_id === p.id).reduce((s, l) => s + l.quantity, 0);

  function add(p: TotemProduct) {
    if (p.price <= 0) return setNotice(`${p.name} está sem preço.`);
    const left = leftOf(p);
    if (left <= 0) return setNotice(`${p.name}: estoque esgotado.`);
    const at = cart.findIndex(l => l.product_id === p.id && l.discount === 0);
    if (p.fractional && at < 0) { setCart(list => [...list, line(p, Math.min(1, left))]); setSheet({ kind: 'qty', index: cart.length }); return; }
    const step = Math.min(1, left);
    setCart(list => at < 0 ? [...list, line(p, step)] : list.map((l, i) => i === at ? { ...l, quantity: round4(l.quantity + step) } : l));
    setNotice('');
  }
  const line = (p: TotemProduct, quantity: number): CartLine => ({ product_id: p.id, name: p.name, sku: p.sku ?? '', unit: p.unit, quantity, price: p.price, discount: 0 });
  const round4 = (v: number) => Math.round(v * 10000) / 10000;
  function setQuantity(index: number, quantity: number) {
    const item = cart[index]; const p = products.find(x => x.id === item?.product_id);
    if (!item) return;
    if (quantity <= 0) { removeLine(index); return; }
    if (p && quantity - item.quantity > leftOf(p) + 0.00001) { setNotice(`Estoque insuficiente. Disponível: ${qtyText(leftOf(p) + item.quantity)}.`); return; }
    const next = cart.map((l, i) => i === index ? { ...l, quantity: round4(quantity), discount: Math.min(l.discount, round2(quantity * l.price)) } : l);
    setCart(next); setDiscount(d => Math.min(d, subtotalOf(next)));
  }
  function removeLine(index: number) {
    const next = cart.filter((_, i) => i !== index);
    setCart(next); setDiscount(d => Math.min(d, subtotalOf(next)));
    if (!next.length) { setOrder(null); setCartOpen(false); }
  }
  function clear() { setCart([]); setDiscount(0); setCustomer(null); setOrder(null); setCartOpen(false); setPayError(''); }

  // Leitor de código de barras: digita rápido e termina com Enter, mesmo sem nenhum campo selecionado.
  const scan = useRef({ text: '', at: 0 });
  const onScan = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    onScan.current = e => {
      if (!idle && !(cart.length && !sheet && !saving)) return;
      if (seed || movement || cashGate || cashPanel) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) return;
      const now = Date.now();
      if (now - scan.current.at > 400) scan.current.text = '';
      scan.current.at = now;
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { scan.current.text += e.key; return; }
      if (e.key !== 'Enter' || scan.current.text.length < 3) return;
      e.preventDefault();
      const code = scan.current.text; scan.current.text = '';
      const p = findByCode(products, code);
      if (p) add(p); else setNotice(`Código ${code} não encontrado.`);
    };
  });
  useEffect(() => { const listen = (e: KeyboardEvent) => onScan.current(e); window.addEventListener('keydown', listen); return () => window.removeEventListener('keydown', listen); }, []);

  function searchEnter() {
    const p = findByCode(products, search) ?? (found.length === 1 ? found[0] : undefined);
    if (p) { add(p); setSearch(''); }
  }

  /** Confere o caixa antes de receber. Sem internet, vale o último caixa conhecido, se for de hoje. */
  async function pay() {
    if (!cart.length || total <= 0) return;
    setPayError(''); setCartOpen(false);
    if (cash !== 'open') {
      if (!connected) { setNotice(cash === 'expired' ? 'O caixa guardado é de outro dia. Conecte à internet para abrir o de hoje.' : 'Para vender sem internet, o caixa precisa ter sido aberto antes.'); return; }
      setCashGate({ state: cash, pay: true }); return;
    }
    setSheet({ kind: 'pay' });
  }

  const docModel: SaleDocumentModel = connected ? model : 'pre_sale';
  async function confirm(r: CheckoutResult) {
    if (!snapshot || saving) return;
    const block = connected && docModel === 'nfce' ? nfceBlock(total, customer?.document ?? '') : '';
    if (block) { setPayError(block); return; }
    setSaving(true); setPayError('');
    const createdAt = new Date().toISOString();
    const labels = [...new Set([...r.payments.map(p => p.interest ? `${p.label} (+ ${money(p.interest)} de juros)` : p.label), ...(r.term ? [r.term.label] : [])])].join(' + ');
    const sale: QueuedSale = {
      id: newId(), staffId: snapshot.staffId, createdAt, offline: !connected, status: 'pending', lines: cart, subtotal, discount, total, change: r.change,
      payment: labels, customer: customer?.id ? customer.name : customer ? 'Consumidor' : '', document: customer?.document ?? '', orderId: order?.id,
      payload: {
        staff_id: snapshot.staffId, expected_total: total, occurred_at: createdAt, offline: !connected, self_service_order_id: order?.id ?? null,
        sale: {
          customer_id: customer?.id || null, consumer_document: customer && !customer.id ? customer.document : null, document_model: docModel,
          price_table_id: catalog?.tableId ?? null, channel: 'pdv', discount,
          items: cart.map(l => ({ product_id: l.product_id, quantity: l.quantity, discount: l.discount })),
          payments: r.payments.map(p => ({ method: p.method, amount: p.amount, ...(p.acquirer ? { provider: p.acquirer, card_brand_code: p.brand, card_acquirer_cnpj: p.acquirer, card_installments: p.installments ?? 1 } : {}), ...(p.interest ? { interest_amount: p.interest } : {}) })),
          ...(r.term ? { term: { payment_term_id: r.term.payment_term_id, installments: r.term.installments } } : {}),
        },
      },
    };
    const out = await t.sell(sale).catch(() => null);
    setSaving(false);
    if (!out) { setPayError('Não foi possível guardar a venda neste aparelho. Ela não foi registrada: libere espaço e tente de novo.'); return; }
    if (out.state === 'refused') { setPayError(saleErrorText(out.error)); return; }
    const sent = out.state === 'sent';
    const saved = sent ? { ...sale, saleId: String(out.result?.sale_id ?? ''), saleNumber: String(out.result?.number ?? '') } : sale;
    clear(); setSearch('');
    setSheet({ kind: 'done', sale: saved, sent, number: saved.saleNumber ?? '' });
    if (sent) window.dispatchEvent(new CustomEvent('thorgestao:sale-completed', { detail: receiptOf(saved) }));
    void t.refresh();
  }

  function openOrder(o: SelfOrder) {
    if (cart.length && !window.confirm('Trocar a venda em andamento por este pedido?')) return;
    const lines: CartLine[] = []; const missing: string[] = [];
    for (const i of o.items) {
      const p = products.find(x => x.id === i.product_id);
      if (p && availableStock(p, queue) >= i.quantity) lines.push(line(p, i.quantity)); else missing.push(i.name);
    }
    if (!lines.length) { setNotice('Nenhum item deste pedido está disponível agora.'); return; }
    setCart(lines); setDiscount(0); setOrder({ id: o.id, number: o.number, method: o.payment_method, plan: o.payments ?? undefined });
    setCustomer(o.consumer_document ? { id: '', name: '', document: o.consumer_document } : null);
    setSheet(null); setCartOpen(true);
    const now = subtotalOf(lines);
    setNotice(missing.length ? `Fora do pedido, sem estoque: ${missing.join(', ')}.` : Math.abs(now - num(o.total)) > 0.009 ? `O preço mudou: o pedido era ${money(o.total)} e agora dá ${money(now)}.` : '');
  }
  function redo(s: QueuedSale) {
    if (cart.length) { setNotice('Termine ou cancele a venda em andamento antes de refazer esta.'); return; }
    const lines = s.lines.map(l => { const p = products.find(x => x.id === l.product_id); return p ? { ...l, price: p.price } : l; });
    setCart(lines); setDiscount(Math.min(s.discount, subtotalOf(lines))); setCustomer(null); setOrder(null);
    void t.discard(s.id); setSheet(null); setCartOpen(true);
  }
  const openCustomer = () => { backToPay.current = sheet?.kind === 'pay'; setSheet({ kind: 'customer' }); };
  const closeCustomer = useCallback(() => setSheet(backToPay.current ? { kind: 'pay' } : null), []);
  function chooseCustomer(c: SaleCustomer | null) { setCustomer(c); if (c) closeCustomer(); }

  async function fullscreen() {
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); } catch {}
    setSheet(null);
  }
  async function leave() {
    if (waiting.length && !window.confirm(`Há ${waiting.length} venda(s) ainda não enviada(s). Elas ficam guardadas neste aparelho e são enviadas quando o mesmo operador entrar. Sair?`)) return;
    await t.forget(); await logout();
  }

  if (t.phase === 'loading') return <main className={styles.root} data-thor-feedback-ui="true"><div className={styles.center}><b className={styles.bolt}>ϟ</b><p>Abrindo o totem...</p></div></main>;
  if (t.phase !== 'ready' || !snapshot) return <main className={styles.root} data-thor-feedback-ui="true"><div className={styles.center}>
    <b className={styles.bolt}>ϟ</b>
    <h1>{t.phase === 'login' ? 'Entre para usar o totem' : t.problem === 'offline' ? 'Sem internet' : 'Totem indisponível'}</h1>
    <p>{t.phase === 'login' ? 'Use o seu login do Thor Gestão.' : t.problem === 'offline' ? 'No primeiro uso o totem precisa de internet para baixar os produtos. Depois ele funciona sem ela.' : t.problem === 'pdv_operator_not_linked' ? 'Seu usuário não está vinculado a um operador de caixa. Cadastre em Usuários PDV um operador com o mesmo e-mail do seu login.' : saleErrorText(t.problem)}</p>
    {t.phase === 'login' ? <a className={styles.go} href="/login?next=/totem">Entrar</a> : <button type="button" className={styles.go} onClick={() => window.location.reload()}>Tentar de novo</button>}
  </div></main>;

  const lineAt = sheet && 'index' in sheet ? cart[sheet.index] : undefined;
  return <main className={styles.root} data-thor-feedback-ui="true">
    <header className={styles.bar}>
      <div className={styles.brand}><b className={styles.bolt}>ϟ</b><span><strong>{snapshot.branch || 'Thor Totem'}</strong><small>{snapshot.operator}{snapshot.cash?.pos ? ` · ${snapshot.cash.pos}` : ''}</small></span></div>
      <div className={styles.barRight}>
        {snapshot.selfService && <button type="button" className={styles.barBtn} aria-label={`Pedidos do autoatendimento: ${orders.length}`} onClick={() => setSheet({ kind: 'orders' })}><SaleIcon.bag size={22} /><span>Pedidos</span>{orders.length > 0 && <i>{orders.length}</i>}</button>}
        <button type="button" className={`${styles.net} ${connected ? styles.netOk : styles.netOff}`} onClick={() => setSheet({ kind: 'queue' })}>
          <u aria-hidden="true" />{t.needLogin ? 'Entrar de novo' : connected ? 'Online' : 'Sem internet'}{waiting.length > 0 && <i className={rejected.length ? styles.alarm : ''}>{waiting.length}</i>}
        </button>
        <button type="button" className={styles.barBtn} onClick={() => setSheet({ kind: 'menu' })} aria-label="Menu"><SaleIcon.list size={24} /></button>
      </div>
    </header>

    {t.needLogin && <p className={styles.strip}>Sua sessão terminou. As vendas ficam guardadas até você entrar. <a href="/login?next=/totem">Entrar</a></p>}
    {rejected.length > 0 && <p className={`${styles.strip} ${styles.stripBad}`}>{rejected.length === 1 ? 'Uma venda precisa' : `${rejected.length} vendas precisam`} da sua atenção. <button type="button" onClick={() => setSheet({ kind: 'queue' })}>Ver</button></p>}

    <div className={styles.body}>
      <section className={styles.shop} aria-label="Produtos">
        <label className={styles.find}><SaleIcon.search size={24} /><input value={search} onChange={e => { setSearch(e.target.value); setShown(PAGE); }} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); searchEnter(); } }} placeholder="Nome, código ou código de barras" aria-label="Pesquisar produto" autoComplete="off" enterKeyHint="search" />{search && <button type="button" onClick={() => setSearch('')} aria-label="Limpar pesquisa">×</button>}</label>
        {categories.length > 1 && <nav className={styles.cats} aria-label="Grupos">{['', ...categories].map(c => <button key={c} type="button" className={category === c ? styles.on : ''} aria-pressed={category === c} onClick={() => { setCategory(c); setShown(PAGE); }}>{c || 'Todos'}</button>)}</nav>}
        <div className={styles.tiles}>
          {found.slice(0, shown).map(p => { const left = leftOf(p); const src = photoOf(p); return <button key={p.id} type="button" className={styles.tile} disabled={left <= 0 || p.price <= 0} onClick={() => add(p)}>
            <span className={styles.photo}>{src ? <img src={src} alt="" loading="lazy" onError={e => { e.currentTarget.style.display = 'none'; }} /> : null}<SaleIcon.box size={34} /></span>
            <b>{p.name}</b><strong>{money(p.price)}{p.fractional && <small>/{p.unit}</small>}</strong><em>{left > 0 ? `${qtyText(left)} ${p.unit}` : 'Esgotado'}</em>
          </button>; })}
        </div>
        {!found.length && <p className={styles.none}>{!catalog ? 'Baixando os produtos...' : products.length ? 'Nenhum produto encontrado.' : 'Nenhum produto ativo nesta empresa.'}</p>}
        {found.length > shown && <button type="button" className={styles.soft} onClick={() => setShown(n => n + PAGE)}>Mostrar mais ({found.length - shown})</button>}
      </section>

      <aside className={`${styles.basket} ${cartOpen ? styles.basketOpen : ''}`} aria-label="Venda">
        <header><h2>{order ? `Pedido ${order.number}` : 'Venda'}</h2>{cart.length > 0 && <button type="button" onClick={() => { if (window.confirm('Cancelar a venda em andamento?')) clear(); }}>Cancelar</button>}<button type="button" className={styles.hideCart} onClick={() => setCartOpen(false)}>Fechar</button></header>
        <button type="button" className={styles.who} onClick={openCustomer}><SaleIcon.user size={22} /><span>{customer ? <><small>{customer.id ? 'Cliente' : `${documentLabel(customer.document)} na nota`}</small><b>{customer.id ? customer.name : fmtDocument(customer.document)}</b></> : <b>Cliente ou CPF na nota</b>}</span></button>
        <ul className={styles.lines}>
          {cart.map((l, i) => <li key={`${l.product_id}-${i}`}>
            <div><b>{l.name}</b><span>{money(l.price)}{l.discount > 0 && <em> − {money(l.discount)}</em>}</span></div>
            <div className={styles.lineTools}>
              <button type="button" onClick={() => setQuantity(i, l.quantity - 1)} aria-label={`Diminuir ${l.name}`}>−</button>
              <button type="button" className={styles.qty} onClick={() => setSheet({ kind: 'qty', index: i })} aria-label={`Quantidade de ${l.name}`}>{qtyText(l.quantity)}</button>
              <button type="button" onClick={() => setQuantity(i, l.quantity + 1)} aria-label={`Aumentar ${l.name}`}>+</button>
              {!order && <button type="button" className={styles.off} onClick={() => setSheet({ kind: 'lineDiscount', index: i })} aria-label={`Desconto em ${l.name}`}>%</button>}
              <strong>{money(round2(l.quantity * l.price) - l.discount)}</strong>
            </div>
          </li>)}
          {!cart.length && <li className={styles.empty}>Toque nos produtos ou use o leitor de código de barras.</li>}
        </ul>
        <footer>
          {!order && cart.length > 0 && <button type="button" className={styles.disc} onClick={() => setSheet({ kind: 'discount' })}><span>Desconto</span><b>{discount > 0 ? `− ${money(discount)}` : 'Adicionar'}</b></button>}
          <p className={styles.sum}><span>Total</span><b>{money(total)}</b></p>
          <button type="button" className={styles.go} disabled={!cart.length || total <= 0} onClick={() => void pay()}>Receber</button>
        </footer>
      </aside>
    </div>
    {cart.length > 0 && !cartOpen && <button type="button" className={styles.peek} onClick={() => setCartOpen(true)}><span>{count} {count === 1 ? 'item' : 'itens'}</span><b>{money(total)}</b><span>Ver venda</span></button>}
    {notice && <div className={styles.toastBox} role="status">{notice}</div>}

    {sheet?.kind === 'pay' && <Checkout total={total} options={snapshot.options} online={connected} selfOrder={!!order} suggested={order?.method} plan={order?.plan} customer={customer} saving={saving} error={payError} onClose={() => { setSheet(null); setPayError(''); }} onCustomer={openCustomer} onConfirm={r => void confirm(r)} />}
    {sheet?.kind === 'qty' && lineAt && <PadSheet title={lineAt.name} mode={products.find(p => p.id === lineAt.product_id)?.fractional ? 'weight' : 'qty'} start={lineAt.quantity} suffix={lineAt.unit} onClose={() => setSheet(null)} onSave={v => { setQuantity(sheet.index, v); setSheet(null); }} />}
    {sheet?.kind === 'lineDiscount' && lineAt && <DiscountSheet title={`Desconto em ${lineAt.name}`} base={round2(lineAt.quantity * lineAt.price)} current={lineAt.discount} onClose={() => setSheet(null)} onSave={v => { const next = cart.map((l, i) => i === sheet.index ? { ...l, discount: v } : l); setCart(next); setDiscount(d => Math.min(d, subtotalOf(next))); setSheet(null); }} />}
    {sheet?.kind === 'discount' && <DiscountSheet title="Desconto na venda" base={subtotal} current={discount} onClose={() => setSheet(null)} onSave={v => { setDiscount(v); setSheet(null); }} />}
    {sheet?.kind === 'customer' && <Panel title="Cliente ou CPF na nota" onClose={closeCustomer}>
      {customer && <p className={styles.picked}><b>{customer.id ? customer.name : fmtDocument(customer.document)}</b><button type="button" onClick={() => setCustomer(null)}>Remover</button></p>}
      {connected && !order && !customer && <div className={`${studio.studio} ${styles.reuse}`} data-own-style=""><SaleCustomerPicker value={null} onChange={chooseCustomer} onRegister={setSeed} inline /></div>}
      {!connected && <p className={styles.hint}>Sem internet dá para informar o CPF ou CNPJ. A busca de clientes volta com a conexão.</p>}
      {!customer && <DocumentPad onDone={d => chooseCustomer({ id: '', name: '', document: d })} />}
    </Panel>}
    {sheet?.kind === 'orders' && <Panel title="Pedidos do autoatendimento" onClose={() => setSheet(null)}>
      {!connected && <p className={styles.hint}>Sem internet. Esta é a última lista recebida; para receber um pedido é preciso conexão.</p>}
      {orders.length ? <ul className={styles.list}>{orders.map(o => <li key={o.id}><strong className={styles.bigNo}>{o.number}</strong><div><b>{o.customer_name || 'Cliente'}</b><span>{o.items.reduce((s, i) => s + i.quantity, 0)} item(ns) · {new Date(o.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}{o.kiosk ? ` · ${o.kiosk}` : ''}</span></div><b>{money(o.total)}</b><button type="button" className={styles.soft} disabled={!connected} onClick={() => openOrder(o)}>Receber</button></li>)}</ul> : <p className={styles.none}>Nenhum pedido esperando.</p>}
    </Panel>}
    {sheet?.kind === 'queue' && <Panel title="Vendas deste totem" onClose={() => setSheet(null)}>
      <p className={styles.hint}>{connected ? 'Conectado. As vendas são enviadas na hora.' : 'Sem conexão. As vendas ficam guardadas aqui e são enviadas sozinhas quando a internet voltar.'}{catalog && ` Produtos atualizados em ${new Date(catalog.at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}.`}</p>
      {queue.length ? <ul className={styles.list}>{[...queue].reverse().map(s => { const own = s.staffId === snapshot.staffId; return <li key={s.id} className={s.status === 'rejected' ? styles.wrong : ''}>
        <div><b>{s.status === 'sent' ? `Venda nº ${s.saleNumber}` : s.status === 'pending' ? 'A enviar' : 'Não entrou'}</b><span>{new Date(s.createdAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} · {s.payment}{!own && ' · outro operador'}</span>{s.status === 'rejected' && <em>{saleErrorText(s.error)}</em>}</div>
        <b>{money(s.total)}</b>
        <div className={styles.rowBtns}>
          <button type="button" className={styles.soft} onClick={() => { if (!printText(build44(receiptOf(s), 'pre_sale'))) setNotice('O navegador bloqueou a impressão. Libere pop-ups.'); }}>Comprovante</button>
          {s.status === 'sent' && own && <button type="button" className={styles.soft} disabled={!connected} onClick={() => { setSheet(null); window.dispatchEvent(new CustomEvent('thorgestao:sale-completed', { detail: { ...receiptOf(s), ask: true } })); }}>NFC-e</button>}
          {s.status === 'rejected' && own && <><button type="button" className={styles.soft} disabled={!connected} onClick={() => void t.retry(s)}>Enviar de novo</button><button type="button" className={styles.soft} onClick={() => redo(s)}>Refazer</button><button type="button" className={styles.danger} onClick={() => { if (window.confirm(`Descartar a venda de ${money(s.total)}? Ela não será registrada em lugar nenhum. Só faça isso se o dinheiro foi devolvido.`)) void t.discard(s.id); }}>Descartar</button></>}
        </div>
      </li>; })}</ul> : <p className={styles.none}>Nenhuma venda nos últimos dias.</p>}
    </Panel>}
    {sheet?.kind === 'menu' && <Panel title="Menu" onClose={() => setSheet(null)}>
      <div className={styles.menu}>
        <button type="button" disabled={!connected} onClick={() => { setSheet(null); if (cash === 'none') setCashGate({ state: 'none', pay: false }); else setCashPanel(true); }}><SaleIcon.calculator size={28} />{cash === 'none' ? 'Abrir caixa' : 'Meu caixa'}</button>
        <button type="button" disabled={!connected} onClick={() => { setSheet(null); setMovement('withdrawal'); }}><SaleIcon.minusCircle size={28} />Sangria</button>
        <button type="button" disabled={!connected} onClick={() => { setSheet(null); setMovement('supply'); }}><SaleIcon.plusCircle size={28} />Suprimento</button>
        <button type="button" onClick={() => setSheet({ kind: 'queue' })}><SaleIcon.clock size={28} />Vendas deste totem</button>
        <button type="button" disabled={!connected || t.refreshing} onClick={() => { void t.refresh(true); void t.loadCatalog().then(ok => { setNotice(ok ? 'Produtos e preços atualizados.' : 'Não foi possível atualizar agora.'); setSheet(null); }); }}><SaleIcon.box size={28} />{t.refreshing ? 'Atualizando...' : 'Atualizar produtos'}</button>
        <button type="button" onClick={() => void fullscreen()}><SaleIcon.grid size={28} />Tela cheia</button>
        {install && <button type="button" onClick={() => { void install.prompt(); setInstall(null); setSheet(null); }}><SaleIcon.plusCircle size={28} />Instalar neste totem</button>}
        <button type="button" disabled={!connected} onClick={() => { window.location.href = '/dashboard/vendas/nova'; }}><SaleIcon.cart size={28} />Abrir Nova Venda</button>
        <button type="button" disabled={!connected} onClick={() => void leave()}><SaleIcon.user size={28} />Sair</button>
      </div>
    </Panel>}
    {sheet?.kind === 'done' && <div className={styles.cover} role="dialog" aria-modal="true" aria-label="Venda concluída"><div className={styles.center}>
      <span className={`${styles.mark} ${sheet.sent ? '' : styles.markWait}`}>{sheet.sent ? <SaleIcon.check size={64} /> : <SaleIcon.clock size={64} />}</span>
      <h1>{sheet.sent ? `Venda nº ${sheet.number} concluída` : 'Venda guardada no totem'}</h1>
      <p className={styles.bigSum}>{money(sheet.sale.total)}</p>
      {sheet.sale.change > 0 && <p className={styles.change}>Troco <b>{money(sheet.sale.change)}</b></p>}
      {!sheet.sent && <p>Ela será enviada sozinha assim que o totem se conectar ao sistema. A NFC-e pode ser emitida depois do envio, em Vendas deste totem.</p>}
      <div className={styles.rowBtns}>
        <button type="button" className={styles.soft} onClick={() => { if (!printText(build44(receiptOf(sheet.sale), 'pre_sale'))) setNotice('O navegador bloqueou a impressão. Libere pop-ups.'); }}>Imprimir comprovante</button>
        <button type="button" className={styles.go} onClick={() => setSheet(null)} autoFocus>Nova venda</button>
      </div>
    </div></div>}

    <div className={`${studio.studio} ${styles.host}`} data-own-style="">
      <div className={styles.docChoice}><SalePrintControl onModelChange={setModel} /></div>
      {seed && <SaleCustomerRegister seed={seed} onClose={() => setSeed(null)} onDone={c => { setSeed(null); chooseCustomer(c); }} />}
      {movement && <SaleCashMovement key={movement} type={movement} onClose={() => setMovement(null)} onOpenCash={() => { setMovement(null); setCashGate({ state: 'none', pay: false }); }} />}
      {cashGate && <SaleCashOpen state={cashGate.state} forSale={cashGate.pay} onClose={() => setCashGate(null)} onCloseOld={() => { setCashGate(null); setCashPanel(true); }} onOpened={() => { const next = cashGate.pay; setCashGate(null); void t.refresh().then(ok => { if (ok && next) setSheet({ kind: 'pay' }); }); }} />}
    </div>
    {cashPanel && <Panel title="Meu caixa" onClose={() => { setCashPanel(false); void t.refresh(); }}><div className={`${studio.studio} ${styles.reuse}`} data-own-style=""><SaleUserCashControl onOpenCash={() => { setCashPanel(false); setCashGate({ state: 'none', pay: false }); }} onUnlinked={() => setCashPanel(false)} /></div></Panel>}
  </main>;
}

function Panel({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => { const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc); }, [onClose]);
  return <div className={styles.veil} role="presentation" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
    <section className={styles.panel} role="dialog" aria-modal="true" aria-label={title}><header><h2>{title}</h2><button type="button" onClick={onClose} aria-label="Fechar">×</button></header>{children}</section>
  </div>;
}

function PadSheet({ title, mode, start, suffix, onClose, onSave }: { title: string; mode: PadMode; start: number; suffix: string; onClose: () => void; onSave: (v: number) => void }) {
  const [digits, setDigits] = useState(padDigits(mode, start));
  const save = () => onSave(padNumber(mode, digits));
  return <Panel title={title} onClose={onClose}><div className={styles.shown}><small>Quantidade</small><b>{padText(mode, digits)} {suffix}</b></div><NumberPad fresh mode={mode} digits={digits} onChange={setDigits} onEnter={save} /><button type="button" className={styles.go} onClick={save}>{padNumber(mode, digits) > 0 ? 'Confirmar' : 'Remover da venda'}</button></Panel>;
}

function DiscountSheet({ title, base, current, onClose, onSave }: { title: string; base: number; current: number; onClose: () => void; onSave: (v: number) => void }) {
  const [mode, setMode] = useState<'percent' | 'money'>(current > 0 ? 'money' : 'percent');
  const [digits, setDigits] = useState(current > 0 ? padDigits('money', current) : '');
  const raw = padNumber(mode, digits);
  const value = round2(mode === 'percent' ? base * Math.min(raw, 100) / 100 : Math.min(raw, base));
  return <Panel title={title} onClose={onClose}>
    <div className={styles.seg}>{(['percent', 'money'] as const).map(m => <button key={m} type="button" className={mode === m ? styles.on : ''} aria-pressed={mode === m} onClick={() => { setMode(m); setDigits(''); }}>{m === 'percent' ? 'Em %' : 'Em R$'}</button>)}</div>
    <div className={styles.shown}><small>{money(base)} − {money(value)} = {money(base - value)}</small><b>{mode === 'percent' ? `${padText(mode, digits)}%` : `R$ ${padText(mode, digits)}`}</b></div>
    <NumberPad key={mode} fresh mode={mode} digits={digits} onChange={setDigits} onEnter={() => onSave(value)} />
    <div className={styles.rowBtns}>{current > 0 && <button type="button" className={styles.soft} onClick={() => onSave(0)}>Tirar desconto</button>}<button type="button" className={styles.go} onClick={() => onSave(value)}>Aplicar</button></div>
  </Panel>;
}
