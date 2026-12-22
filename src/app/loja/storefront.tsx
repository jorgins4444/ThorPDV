'use client';

/* eslint-disable @next/next/no-img-element -- imagens de produto e banner vêm de endereços livres do lojista */

import { useEffect, useMemo, useState, type CSSProperties, type FormEvent } from 'react';
import { findTemplate, googleFontsHref, readableAccent, resolveTheme, socialUrl, storeCopy, storeNotices, textOn } from '@/lib/digital-retail/templates';
import {
  brl, ORDER_ERRORS, PAYMENT_CHOICES, whatsappMessage, whatsappUrl,
  type OrderPayload, type OrderResult, type StoreProduct, type StoreView,
} from '@/lib/digital-retail/types';
import { Rail } from './rail';
import styles from './storefront.module.css';

type CartLine = { id: string; quantity: number };
type Step = 'cart' | 'checkout' | 'done';
type Customer = OrderPayload['customer'] & OrderPayload['delivery'] & { payment_method: string; notes: string };

const EMPTY_CUSTOMER: Customer = { name: '', phone: '', document: '', mode: 'delivery', postal_code: '', street: '', number: '', complement: '', district: '', city: '', state: '', reference: '', payment_method: 'PIX', notes: '' };
const CUSTOMER_KEY = 'thor:loja:cliente:v1';
const PAGE = 24;
const bannerStyle = (b: { background: string; image_url: string }): CSSProperties | undefined => (b.background ? { background: b.background, ...(b.image_url ? {} : { color: textOn(b.background) }) } : undefined);

function initials(name: string) {
  return name.split(/[\s-]+/).filter(w => /^\p{L}/u.test(w)).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '•';
}

function discountPercent(p: StoreProduct) {
  return p.base_price > p.price + 0.009 ? Math.round((1 - p.price / p.base_price) * 100) : 0;
}

export function Storefront({ store, preview = false, createOrder }: {
  store: StoreView;
  preview?: boolean;
  createOrder?: (payload: OrderPayload) => Promise<OrderResult>;
}) {
  const theme = useMemo(() => resolveTheme(store.template, store.theme), [store.template, store.theme]);
  const content = store.content;
  const cartKey = `thor:loja:${store.slug}:carrinho:v1`;

  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [drawer, setDrawer] = useState(false);
  const [step, setStep] = useState<Step>('cart');
  const [detail, setDetail] = useState<StoreProduct | null>(null);
  const [customer, setCustomer] = useState<Customer>(EMPTY_CUSTOMER);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<{ number: number; url: string } | null>(null);
  const [slide, setSlide] = useState(0);
  const [shown, setShown] = useState(PAGE);

  // Carrinho e dados do cliente ficam no aparelho do visitante (não na pré-visualização do editor).
  useEffect(() => {
    if (preview) return;
    try {
      const saved = JSON.parse(localStorage.getItem(cartKey) || '[]');
      if (Array.isArray(saved)) setCart(saved.filter(x => x && typeof x.id === 'string' && Number(x.quantity) > 0));
      const who = JSON.parse(localStorage.getItem(CUSTOMER_KEY) || 'null');
      if (who && typeof who === 'object') setCustomer(c => ({ ...c, ...who, notes: '' }));
    } catch {}
  }, [cartKey, preview]);

  useEffect(() => {
    if (preview) return;
    try { localStorage.setItem(cartKey, JSON.stringify(cart)); } catch {}
  }, [cart, cartKey, preview]);

  // Na vitrine completa, com dois ou mais banners, o último vira a faixa do meio da página.
  const activeBanners = store.banners.filter(b => b.active);
  const middleBanner = theme.layout === 'complete' && activeBanners.length > 1 ? activeBanners[activeBanners.length - 1] : null;
  const banners = middleBanner ? activeBanners.slice(0, -1) : activeBanners;
  useEffect(() => {
    if (banners.length < 2) return;
    const timer = window.setInterval(() => setSlide(s => (s + 1) % banners.length), 6000);
    return () => window.clearInterval(timer);
  }, [banners.length]);

  const byId = useMemo(() => new Map(store.products.map(p => [p.id, p])), [store.products]);
  const categories = store.categories.filter(c => c.active && store.products.some(p => p.category_id === c.id));
  const featured = store.products.filter(p => p.featured).slice(0, 8);
  const filtered = store.products.filter(p => (!category || p.category_id === category) && (!search.trim() || p.name.toLowerCase().includes(search.trim().toLowerCase())));
  const offers = store.products.filter(p => discountPercent(p) > 0 && p.stock > 0).sort((a, b) => discountPercent(b) - discountPercent(a)).slice(0, 10);
  const pictureOf = (id: string) => store.products.find(p => p.category_id === id && p.image_url)?.image_url ?? '';
  const lines = cart.map(l => ({ ...l, product: byId.get(l.id) })).filter((l): l is CartLine & { product: StoreProduct } => Boolean(l.product));
  const count = lines.reduce((s, l) => s + l.quantity, 0);
  const total = lines.reduce((s, l) => s + l.quantity * l.product.price, 0);

  function add(p: StoreProduct, quantity = 1) {
    if (p.stock <= 0) return;
    setCart(c => {
      const current = c.find(x => x.id === p.id);
      const next = Math.min((current?.quantity ?? 0) + quantity, Math.max(Math.floor(p.stock), 1));
      return current ? c.map(x => x.id === p.id ? { ...x, quantity: next } : x) : [...c, { id: p.id, quantity: next }];
    });
    setDetail(null);
    setStep('cart');
    setDrawer(true);
  }

  function setQuantity(id: string, quantity: number) {
    const p = byId.get(id);
    setCart(c => quantity <= 0 ? c.filter(x => x.id !== id) : c.map(x => x.id === id ? { ...x, quantity: Math.min(quantity, Math.max(Math.floor(p?.stock ?? quantity), 1)) } : x));
  }

  // Se a loja só oferece uma das opções, ela vale sempre.
  const mode: 'delivery' | 'pickup' = !store.delivery_enabled ? 'pickup' : !store.pickup_enabled ? 'delivery' : customer.mode;

  const field = (key: keyof Customer) => ({
    value: String(customer[key] ?? ''),
    onChange: (e: { target: { value: string } }) => setCustomer(c => ({ ...c, [key]: e.target.value })),
  });

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (preview || !createOrder) { setError('Pré-visualização: o pedido não é enviado.'); return; }
    setSending(true); setError('');
    const payload: OrderPayload = {
      customer: { name: customer.name.trim(), phone: customer.phone, document: customer.document },
      delivery: mode === 'delivery'
        ? { mode: 'delivery', postal_code: customer.postal_code, street: customer.street, number: customer.number, complement: customer.complement, district: customer.district, city: customer.city, state: customer.state, reference: customer.reference }
        : { mode: 'pickup' },
      payment_method: customer.payment_method,
      notes: customer.notes.trim(),
      items: lines.map(l => ({ product_id: l.id, quantity: l.quantity })),
    };
    try {
      const result = await createOrder(payload);
      if (!result.ok) {
        const base = ORDER_ERRORS[result.error] ?? 'Não foi possível registrar o pedido. Tente novamente.';
        setError(result.error === 'insufficient_stock' && result.name ? `${base} ${result.name}: disponível ${result.available ?? 0}.` : base);
        return;
      }
      const { notes: _notes, ...remember } = customer;
      void _notes;
      try { localStorage.setItem(CUSTOMER_KEY, JSON.stringify(remember)); } catch {}
      const url = whatsappUrl(result.whatsapp, whatsappMessage(store.store_name, result, payload));
      setDone({ number: result.number, url });
      setCart([]);
      setStep('done');
      window.open(url, '_blank', 'noopener');
    } catch {
      setError('Sem conexão com a loja. Confira sua internet e tente novamente.');
    } finally {
      setSending(false);
    }
  }

  const vars = {
    '--accent': theme.accent, '--accent-ink': readableAccent(theme), '--accent-text': theme.accentText, '--bg': theme.background, '--surface': theme.surface,
    '--text': theme.text, '--muted': theme.muted, '--hero-from': theme.heroFrom, '--hero-to': theme.heroTo, '--hero-text': theme.heroText,
    '--radius': `${theme.radius}px`, '--heading': `'${theme.headingFont}', Georgia, serif`, '--body': `'${theme.bodyFont}', Arial, sans-serif`,
  } as CSSProperties;

  const copy = storeCopy(store.template, content);
  const cta = content.cta || 'Ver produtos';
  const notices = storeNotices(content);
  const instagram = socialUrl('instagram', content.instagram);
  const facebook = socialUrl('facebook', content.facebook);
  const whatsapp = store.whatsapp ? whatsappUrl(store.whatsapp, `Olá! Vim pelo catálogo da ${store.store_name}.`) : '';
  const complete = theme.layout === 'complete';
  const menu = theme.layout === 'menu';
  const browsing = !category && !search.trim();
  const ways = [store.delivery_enabled && 'Entrega', store.pickup_enabled && 'Retirada na loja'].filter(Boolean).join(' e ');

  function openCategory(id: string) {
    setCategory(id);
    setSearch('');
    setShown(PAGE);
    document.getElementById('catalogo')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  const activeBanner = banners[slide % Math.max(banners.length, 1)];

  const card = (p: StoreProduct) => {
    const off = discountPercent(p);
    const out = p.stock <= 0;
    return <article key={p.id} className={styles.card}>
      <button type="button" className={styles.cardPic} onClick={() => setDetail(p)} aria-label={`Ver ${p.name}`}>
        {p.image_url ? <img src={p.image_url} alt="" loading="lazy" /> : <span className={styles.noPic}>{initials(p.name)}</span>}
        {off > 0 && <span className={styles.badge}>-{off}%</span>}
        {out && <span className={styles.soldOut}>Esgotado</span>}
      </button>
      <div className={styles.cardBody}>
        {p.category_id && <small className={styles.cardTag}>{store.categories.find(c => c.id === p.category_id)?.name}</small>}
        <h3>{p.name}</h3>
        <div className={styles.price}>{brl(p.price)}{off > 0 && <s>{brl(p.base_price)}</s>}</div>
        <button type="button" className={styles.add} onClick={() => add(p)} disabled={out}>{out ? 'Indisponível' : copy.add}</button>
      </div>
    </article>;
  };

  // Linha do cardápio: texto à esquerda, foto à direita, como nos aplicativos de comida.
  const dish = (p: StoreProduct) => {
    const off = discountPercent(p);
    const out = p.stock <= 0;
    return <article key={p.id} className={styles.dish}>
      <button type="button" className={styles.dishMain} onClick={() => setDetail(p)} aria-label={`Ver ${p.name}`}>
        <span className={styles.dishText}>
          <b>{p.name}</b>
          {p.description && <small>{p.description}</small>}
          <span className={styles.price}>{brl(p.price)}{off > 0 && <s>{brl(p.base_price)}</s>}{off > 0 && <em>-{off}%</em>}</span>
        </span>
        {p.image_url && <img src={p.image_url} alt="" loading="lazy" />}
      </button>
      <button type="button" className={styles.dishAdd} onClick={() => add(p)} disabled={out} aria-label={`${copy.add} ${p.name}`}>{out ? 'Esgotado' : '+'}</button>
    </article>;
  };

  const menuSections = [
    ...categories.map(c => ({ id: c.id, name: c.name, items: filtered.filter(p => p.category_id === c.id) })),
    { id: '', name: categories.length ? 'Outros itens' : copy.catalog, items: filtered.filter(p => !categories.some(c => c.id === p.category_id)) },
  ].filter(x => x.items.length > 0);

  const head = (small: string, title: string) => <div className={styles.sectionHead}><small>{small}</small><h2>{title}</h2></div>;

  return <div className={`${styles.shop} ${preview ? styles.preview : ''}`} data-layout={theme.layout} data-hero={theme.hero} data-card={theme.card} data-header={theme.header} style={vars}>
    {/* React 19 sobe a folha de fontes para o <head>. */}
    <link rel="stylesheet" href={googleFontsHref(theme)} precedence="default" />

    {notices.length === 1 && <div className={styles.announcement}>{notices[0]}</div>}
    {notices.length > 1 && <div className={`${styles.announcement} ${styles.notices}`}>
      {[0, 1].map(copyIndex => <span key={copyIndex} aria-hidden={copyIndex === 1}>{[...notices, ...notices].map((n, i) => <i key={i} aria-hidden={i >= notices.length}>{n}</i>)}</span>)}
    </div>}
    {complete && (whatsapp || content.hours || instagram || facebook) && <div className={styles.strip}>
      {whatsapp && <a href={whatsapp} target="_blank" rel="noopener noreferrer">Atendimento pelo WhatsApp</a>}
      {content.hours && <span>{content.hours}</span>}
      <span className={styles.stripEnd}>
        {instagram && <a href={instagram} target="_blank" rel="noopener noreferrer">Instagram</a>}
        {facebook && <a href={facebook} target="_blank" rel="noopener noreferrer">Facebook</a>}
      </span>
    </div>}

    <header className={styles.header}>
      <a className={styles.brand} href="#inicio">{store.store_name}</a>
      <label className={styles.search}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
        <input value={search} onChange={e => { setSearch(e.target.value); setShown(PAGE); }} placeholder={complete ? 'O que você procura?' : 'Buscar produto...'} aria-label="Buscar produto" />
      </label>
      <button type="button" className={styles.cartButton} onClick={() => { setStep('cart'); setDrawer(true); }}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h2l2.4 11h10.8L21 7H6.2" /><circle cx="9" cy="20" r="1.4" /><circle cx="17" cy="20" r="1.4" /></svg>
        <span>Carrinho</span>{count > 0 && <b>{count}</b>}
      </button>
    </header>

    {complete && categories.length > 0 && <nav className={styles.catBar} aria-label="Categorias">
      <button type="button" aria-current={!category} onClick={() => openCategory('')}>Todos os produtos</button>
      {categories.map(c => <button type="button" key={c.id} aria-current={category === c.id} onClick={() => openCategory(c.id)}>{c.name}</button>)}
    </nav>}

    <section id="inicio" className={styles.hero}>
      {activeBanner ? <a className={styles.banner} href={activeBanner.link_url || '#produtos'} style={bannerStyle(activeBanner)}>
        {activeBanner.image_url && <img src={activeBanner.image_url} alt={activeBanner.title || ''} />}
        {(activeBanner.title || activeBanner.subtitle) && <div className={styles.bannerText}>
          {activeBanner.title && <strong>{activeBanner.title}</strong>}
          {activeBanner.subtitle && <span>{activeBanner.subtitle}</span>}
        </div>}
        {banners.length > 1 && <div className={styles.dots}>{banners.map((b, i) => <button key={b.id} type="button" aria-label={`Banner ${i + 1}`} className={i === slide % banners.length ? styles.dotOn : ''} onClick={e => { e.preventDefault(); setSlide(i); }} />)}</div>}
      </a> : <div className={styles.heroInner}>
        <div className={styles.heroText}>
          <small>{findTemplate(store.template).copy ? findTemplate(store.template).kicker : content.announcement && theme.hero === 'promo' ? 'Ofertas' : 'Catálogo digital'}</small>
          <h1>{copy.headline}</h1>
          <p>{copy.subtitle}</p>
          {menu && <ul className={styles.facts}>{ways && <li>{ways}</li>}{content.hours && <li>{content.hours}</li>}{content.address && <li>{content.address}</li>}</ul>}
          <a className={styles.cta} href="#produtos">{cta}</a>
        </div>
        {theme.hero === 'split' && featured.some(p => p.image_url) ? <div className={styles.heroPhotos}>{featured.filter(p => p.image_url).slice(0, 2).map(p => <button type="button" key={p.id} onClick={() => setDetail(p)} aria-label={`Ver ${p.name}`}><img src={p.image_url} alt="" /></button>)}</div>
          : theme.hero === 'split' && <div className={styles.heroArt}><span>✦</span><strong>Ofertas<br />da semana</strong><small>Novidades para você</small></div>}
        {theme.hero === 'promo' && offers.length > 0 && <div className={styles.promoSeal}><small>até</small><strong>{discountPercent(offers[0])}%</strong><small>de desconto</small></div>}
      </div>}
    </section>

    {theme.hero === 'promo' && theme.layout === 'simple' && <div className={styles.ticker} aria-hidden="true"><span>Ofertas por tempo limitado · Peça pelo WhatsApp · Entrega rápida · Ofertas por tempo limitado · Peça pelo WhatsApp · Entrega rápida ·</span></div>}

    <main id="produtos" className={styles.main}>
      {complete && browsing && categories.length > 1 && <section className={styles.section}>
        {head('Encontre mais rápido', 'Compre por categoria')}
        <div className={styles.tall}>{categories.slice(0, 4).map(c => <button type="button" key={c.id} onClick={() => openCategory(c.id)}>
          {pictureOf(c.id) && <img src={pictureOf(c.id)} alt="" loading="lazy" />}<span><b>{c.name}</b><small>Ver produtos</small></span>
        </button>)}</div>
        {categories.length > 4 && <div className={styles.rounds}>{categories.slice(4, 14).map(c => <button type="button" key={c.id} onClick={() => openCategory(c.id)}>
          <span>{pictureOf(c.id) ? <img src={pictureOf(c.id)} alt="" loading="lazy" /> : initials(c.name)}</span>{c.name}
        </button>)}</div>}
      </section>}

      {!complete && categories.length > 0 && <nav className={styles.categories} aria-label="Categorias">
        <button type="button" className={!category ? styles.catOn : ''} onClick={() => { setCategory(''); setShown(PAGE); }}>Todos</button>
        {categories.map(c => <button type="button" key={c.id} className={category === c.id ? styles.catOn : ''} onClick={() => { setCategory(c.id); setShown(PAGE); }}>{c.name}</button>)}
      </nav>}

      {featured.length > 0 && browsing && <section className={styles.section}>
        {head('Selecionados para você', 'Destaques')}
        {complete || menu ? <Rail label="Destaques">{featured.map(card)}</Rail> : <div className={styles.grid}>{featured.map(card)}</div>}
      </section>}

      {complete && browsing && middleBanner && <a className={`${styles.banner} ${styles.middle}`} href={middleBanner.link_url || '#catalogo'} style={bannerStyle(middleBanner)}>
        {middleBanner.image_url && <img src={middleBanner.image_url} alt={middleBanner.title || ''} loading="lazy" />}
        {(middleBanner.title || middleBanner.subtitle) && <div className={styles.bannerText}>
          {middleBanner.title && <strong>{middleBanner.title}</strong>}
          {middleBanner.subtitle && <span>{middleBanner.subtitle}</span>}
        </div>}
      </a>}

      {complete && browsing && offers.length > 0 && <section className={`${styles.section} ${styles.offers}`}>
        <div className={styles.offersSide}><small>Até {discountPercent(offers[0])}% de desconto</small><h2>Ofertas da loja</h2><p>Preços menores enquanto durar o estoque.</p></div>
        <Rail label="Ofertas da loja">{offers.map(card)}</Rail>
      </section>}

      <section id="catalogo" className={styles.section}>
        {(!menu || !browsing) && head(search.trim() ? `${filtered.length} ${filtered.length === 1 ? 'resultado' : 'resultados'}` : 'Escolha com facilidade', category ? store.categories.find(c => c.id === category)?.name ?? '' : copy.catalog)}
        {!filtered.length ? <p className={styles.empty}>{store.products.length ? 'Nenhum produto encontrado.' : 'Em breve, novos produtos por aqui.'}</p>
          : menu ? menuSections.map(x => <div key={x.id || 'outros'} className={styles.menuSection}>{!category && <h2>{x.name}</h2>}<div className={styles.dishes}>{x.items.map(dish)}</div></div>)
          : <>
            <div className={styles.grid}>{filtered.slice(0, shown).map(card)}</div>
            {filtered.length > shown && <button type="button" className={styles.more} onClick={() => setShown(n => n + PAGE)}>Ver mais produtos ({filtered.length - shown})</button>}
          </>}
      </section>
    </main>

    <section className={styles.about}>
      <h2>Comprar ficou mais simples.</h2>
      <p>{content.about || 'Monte seu carrinho e finalize o pedido com a nossa equipe pelo WhatsApp.'}</p>
    </section>

    {theme.layout !== 'simple' && <section className={styles.columns} aria-label="Informações da loja">
      <div><b>{store.store_name}</b>{content.address && <span>{content.address}</span>}{instagram && <a href={instagram} target="_blank" rel="noopener noreferrer">Instagram</a>}{facebook && <a href={facebook} target="_blank" rel="noopener noreferrer">Facebook</a>}</div>
      {categories.length > 0 && <div><b>Categorias</b>{categories.slice(0, 6).map(c => <button type="button" key={c.id} onClick={() => openCategory(c.id)}>{c.name}</button>)}</div>}
      <div><b>Atendimento</b>{content.hours && <span>{content.hours}</span>}{ways && <span>{ways}</span>}{whatsapp && <a href={whatsapp} target="_blank" rel="noopener noreferrer">Falar no WhatsApp</a>}</div>
      <div><b>Formas de pagamento</b>{PAYMENT_CHOICES.map(p => <span key={p}>{p}</span>)}</div>
    </section>}

    <footer className={styles.footer}>
      <b>{store.store_name}</b>
      <span>{content.footer || `© ${new Date().getFullYear()} · Pedidos pelo WhatsApp`}</span>
      {whatsapp && <a href={whatsapp} target="_blank" rel="noopener noreferrer">Atendimento via WhatsApp ↗</a>}
    </footer>

    {theme.layout !== 'simple' && whatsapp && !drawer && <a className={styles.whats} href={whatsapp} target="_blank" rel="noopener noreferrer" aria-label="Falar com a loja no WhatsApp">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1.3-4A8 8 0 1 1 8.300 19z" /><path d="M9 9c0 3.500 2.500 6 6 6l.8-1.700-2-1-1 .9c-.9-.4-1.600-1.100-2-2l.9-1-1-2z" /></svg>
    </a>}

    {count > 0 && !drawer && <button type="button" className={styles.floatingCart} onClick={() => { setStep('cart'); setDrawer(true); }}>
      Ver carrinho · {count} {count === 1 ? 'item' : 'itens'} · {brl(total)}
    </button>}

    {detail && <div className={styles.backdrop} onClick={() => setDetail(null)}>
      <div className={styles.detail} role="dialog" aria-modal="true" aria-label={detail.name} onClick={e => e.stopPropagation()}>
        <button type="button" className={styles.close} onClick={() => setDetail(null)} aria-label="Fechar">×</button>
        <div className={styles.detailPic}>{detail.image_url ? <img src={detail.image_url} alt="" /> : <span className={styles.noPic}>{initials(detail.name)}</span>}</div>
        <div className={styles.detailBody}>
          <h3>{detail.name}</h3>
          <div className={styles.price}>{brl(detail.price)}{discountPercent(detail) > 0 && <s>{brl(detail.base_price)}</s>}</div>
          {detail.description && <p>{detail.description}</p>}
          <small className={styles.muted}>{detail.stock > 0 ? `Disponível · ${detail.unit}` : 'Esgotado no momento'}</small>
          <button type="button" className={styles.add} onClick={() => add(detail)} disabled={detail.stock <= 0}>Adicionar ao carrinho</button>
        </div>
      </div>
    </div>}

    {drawer && <div className={styles.backdrop} onClick={() => setDrawer(false)}>
      <aside className={styles.drawer} role="dialog" aria-modal="true" aria-label="Carrinho" onClick={e => e.stopPropagation()}>
        <header>
          <h3>{step === 'checkout' ? 'Seus dados' : step === 'done' ? 'Pedido enviado' : 'Seu carrinho'}</h3>
          <button type="button" className={styles.close} onClick={() => setDrawer(false)} aria-label="Fechar">×</button>
        </header>

        {step === 'cart' && <>
          <div className={styles.lines}>
            {lines.length === 0 ? <p className={styles.empty}>Seu carrinho está vazio.</p> : lines.map(l => <div key={l.id} className={styles.line}>
              <span className={styles.lineThumb}>{l.product.image_url ? <img src={l.product.image_url} alt="" /> : initials(l.product.name)}</span>
              <span className={styles.lineName}><b>{l.product.name}</b><small>{brl(l.product.price)}</small></span>
              <span className={styles.stepper}>
                <button type="button" onClick={() => setQuantity(l.id, l.quantity - 1)} aria-label="Diminuir">−</button>
                <b>{l.quantity}</b>
                <button type="button" onClick={() => setQuantity(l.id, l.quantity + 1)} aria-label="Aumentar" disabled={l.quantity >= l.product.stock}>+</button>
              </span>
              <strong>{brl(l.quantity * l.product.price)}</strong>
            </div>)}
          </div>
          <footer className={styles.drawerFoot}>
            <div className={styles.total}><span>Total</span><strong>{brl(total)}</strong></div>
            <button type="button" className={styles.primary} disabled={!lines.length} onClick={() => { setError(''); setStep('checkout'); }}>Continuar</button>
          </footer>
        </>}

        {step === 'checkout' && <form className={styles.form} onSubmit={submit}>
          <div className={styles.fields}>
            <label className={styles.wide}>Nome completo<input required minLength={3} autoComplete="name" {...field('name')} /></label>
            <label>WhatsApp<input required inputMode="tel" autoComplete="tel" placeholder="(11) 99999-9999" {...field('phone')} /></label>
            <label>CPF/CNPJ <em>(opcional)</em><input inputMode="numeric" {...field('document')} /></label>
          </div>
          {store.delivery_enabled && store.pickup_enabled && <div className={styles.modes} role="radiogroup" aria-label="Entrega ou retirada">
            <button type="button" role="radio" aria-checked={mode === 'delivery'} className={mode === 'delivery' ? styles.modeOn : ''} onClick={() => setCustomer(c => ({ ...c, mode: 'delivery' }))}>Entrega</button>
            <button type="button" role="radio" aria-checked={mode === 'pickup'} className={mode === 'pickup' ? styles.modeOn : ''} onClick={() => setCustomer(c => ({ ...c, mode: 'pickup' }))}>Retirar na loja</button>
          </div>}
          {mode === 'delivery' && <div className={styles.fields}>
            <label>CEP<input inputMode="numeric" autoComplete="postal-code" {...field('postal_code')} /></label>
            <label className={styles.wide}>Rua<input required autoComplete="address-line1" {...field('street')} /></label>
            <label>Número<input required {...field('number')} /></label>
            <label>Complemento<input autoComplete="address-line2" {...field('complement')} /></label>
            <label>Bairro<input required {...field('district')} /></label>
            <label>Cidade<input required autoComplete="address-level2" {...field('city')} /></label>
            <label>UF<input maxLength={2} autoComplete="address-level1" {...field('state')} /></label>
            <label className={styles.wide}>Ponto de referência<input {...field('reference')} /></label>
          </div>}
          <div className={styles.fields}>
            <label className={styles.wide}>Forma de pagamento<select {...field('payment_method')}>{PAYMENT_CHOICES.map(p => <option key={p}>{p}</option>)}</select></label>
            <label className={styles.wide}>Observação<textarea rows={2} maxLength={500} {...field('notes')} /></label>
          </div>
          {mode === 'pickup' && <p className={styles.note}>Retirada na loja: a equipe confirma o horário pelo WhatsApp.</p>}
          {error && <p className={styles.error} role="alert">{error}</p>}
          <footer className={styles.drawerFoot}>
            <div className={styles.total}><span>Total</span><strong>{brl(total)}</strong></div>
            <div className={styles.row}>
              <button type="button" className={styles.secondary} onClick={() => setStep('cart')}>Voltar</button>
              <button className={styles.primary} disabled={sending || !lines.length}>{sending ? 'Enviando...' : 'Finalizar no WhatsApp'}</button>
            </div>
            <small className={styles.muted}>O preço e o estoque são conferidos pela loja ao registrar o pedido.</small>
          </footer>
        </form>}

        {step === 'done' && done && <div className={styles.doneBox}>
          <span className={styles.doneIcon}>✓</span>
          <h4>Pedido #{done.number} registrado!</h4>
          <p>Abrimos o WhatsApp da loja com o resumo do pedido. Envie a mensagem para concluir a compra.</p>
          <a className={styles.primary} href={done.url} target="_blank" rel="noopener noreferrer">Abrir WhatsApp</a>
          <button type="button" className={styles.secondary} onClick={() => { setDrawer(false); setStep('cart'); }}>Continuar comprando</button>
        </div>}
      </aside>
    </div>}
  </div>;
}
