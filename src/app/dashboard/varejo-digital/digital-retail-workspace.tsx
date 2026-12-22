'use client';

/* eslint-disable @next/next/no-img-element -- miniaturas de endereços livres do lojista */

import { platformAddress } from '@/lib/tenant/address';
import type { DomainStatus } from '@/lib/vercel-domains';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CARD_STYLES, findTemplate, HEADER_STYLES, HERO_LAYOUTS, PAGE_LAYOUTS, resolveTheme, STORE_FONTS, STORE_TEMPLATES, storeCopy, withoutSeededTexts,
  type StoreContent, type StoreTheme,
} from '@/lib/digital-retail/templates';
import { brl, parseStoreView, type StoreView } from '@/lib/digital-retail/types';
import { Storefront } from '../../loja/storefront';
import {
  digitalBannerSave, digitalCategorySave, digitalProductSearch, digitalProductSet, digitalStoreGet, digitalStoreSave,
  type DigitalResult,
} from './actions';
import { nicheLabel, nicheTemplate } from '@/lib/niches';
import { erpNicheGet } from '../[...slug]/license-actions';
import { PreviewFrame } from './preview-frame';
import styles from './digital-retail.module.css';

type Tab = 'loja' | 'aparencia' | 'banners' | 'categorias' | 'produtos' | 'pedidos';
type Row = Record<string, unknown>;

const TABS: { id: Tab; label: string }[] = [
  { id: 'loja', label: 'Loja e endereço' },
  { id: 'aparencia', label: 'Aparência' },
  { id: 'banners', label: 'Banners' },
  { id: 'categorias', label: 'Categorias' },
  { id: 'produtos', label: 'Produtos' },
  { id: 'pedidos', label: 'Pedidos' },
];

const ERRORS: Record<string, string> = {
  invalid_session: 'Sua sessão expirou. Entre novamente.',
  module_disabled: 'O módulo Varejo Digital não está liberado para esta empresa. Peça a liberação no ThorControl.',
  migration_missing: 'O banco ainda não tem o Varejo Digital. Aplique a migração 20261222100000_digital_retail.sql.',
  invalid_slug: 'Endereço inválido: use letras minúsculas, números e hífen.',
  reserved_slug: 'Esse endereço é reservado. Escolha outro.',
  slug_in_use: 'Esse endereço já está em uso por outra loja ou base.',
  invalid_domain: 'Domínio inválido. Exemplo: www.minhaloja.com.br',
  domain_is_platform: 'Use um domínio seu; o endereço automático já cobre o domínio da plataforma.',
  domain_in_use: 'Esse domínio já está ligado a outra loja.',
  invalid_whatsapp: 'WhatsApp inválido. Informe DDD e número.',
  whatsapp_required: 'Para publicar a loja, informe o WhatsApp que recebe os pedidos.',
  invalid_price_table: 'Tabela de preços inválida.',
  invalid_name: 'Informe um nome com até 60 caracteres.',
  invalid_image_url: 'A imagem precisa ser um endereço https://',
  invalid_link_url: 'O link precisa começar com https:// ou #',
  banner_empty: 'Informe um título ou uma imagem para o banner.',
  invalid_category: 'Categoria inválida.',
  product_not_found: 'Produto não encontrado.',
  rpc_failed: 'Não foi possível concluir. Tente novamente.',
};

const str = (v: unknown) => (v === null || v === undefined ? '' : String(v));
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const rows = (v: unknown) => (Array.isArray(v) ? v : []) as Row[];
const errorText = (r: DigitalResult) => ERRORS[str(r.error)] ?? `Não foi possível concluir (${str(r.error) || 'erro'}).`;

const COLOR_FIELDS: { key: keyof StoreTheme; label: string }[] = [
  { key: 'accent', label: 'Destaque' }, { key: 'accentText', label: 'Texto no destaque' },
  { key: 'background', label: 'Fundo' }, { key: 'surface', label: 'Cartões' },
  { key: 'text', label: 'Texto' }, { key: 'muted', label: 'Texto secundário' },
  { key: 'heroFrom', label: 'Faixa: cor 1' }, { key: 'heroTo', label: 'Faixa: cor 2' }, { key: 'heroText', label: 'Faixa: texto' },
];

type TemplateFilter = 'nicho' | 'todos' | 'varejo' | 'food' | 'servicos';
const TEMPLATE_FILTERS: { id: TemplateFilter; label: string }[] = [
  { id: 'nicho', label: 'Para o seu nicho' }, { id: 'todos', label: 'Todos' }, { id: 'varejo', label: 'Varejo' }, { id: 'food', label: 'Food' }, { id: 'servicos', label: 'Serviços' },
];

type Draft = {
  store_name: string; slug: string; custom_domain: string; whatsapp: string; published: boolean; price_table_id: string;
  show_out_of_stock: boolean; delivery_enabled: boolean; pickup_enabled: boolean;
  template: string; theme: Partial<StoreTheme>; content: StoreContent;
};

function toDraft(d: Row): Draft {
  return {
    store_name: str(d.store_name), slug: str(d.slug), custom_domain: str(d.custom_domain), whatsapp: str(d.whatsapp),
    published: Boolean(d.published), price_table_id: str(d.price_table_id), show_out_of_stock: Boolean(d.show_out_of_stock),
    delivery_enabled: d.delivery_enabled !== false, pickup_enabled: d.pickup_enabled !== false,
    template: str(d.template) || 'varejo-moderno',
    theme: (d.theme && typeof d.theme === 'object' ? d.theme : {}) as Partial<StoreTheme>,
    content: withoutSeededTexts((d.content && typeof d.content === 'object' ? d.content : {}) as StoreContent),
  };
}

function formatPhone(v: string) {
  const d = v.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return v;
}

/** `initialData` evita a primeira consulta (usado para conferir a tela com dados de exemplo). */
export function DigitalRetailWorkspace({ initialTab = 'loja', initialData }: { initialTab?: Tab; initialData?: Row }) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [data, setData] = useState<Row | null>(initialData ?? null);
  const [draft, setDraft] = useState<Draft | null>(initialData ? toDraft(initialData) : null);
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');

  const [niche, setNiche] = useState({ niche: '', segment: '' });
  const [templateFilter, setTemplateFilter] = useState<TemplateFilter | null>(null);
  useEffect(() => { let alive = true; void erpNicheGet().then(r => { if (alive) setNiche({ niche: r.niche ?? '', segment: r.segment ?? '' }); }); return () => { alive = false; }; }, []);

  const reload = useCallback(async (keepDraft = false) => {
    const r = await digitalStoreGet();
    if (!r.ok) { setLoadError(errorText(r)); return; }
    setLoadError('');
    setData(r);
    if (!keepDraft) setDraft(toDraft(r));
  }, []);

  useEffect(() => { if (!initialData) void reload(); }, [reload, initialData]);

  async function run(action: () => Promise<DigitalResult>, okText: string, keepDraft = true) {
    setBusy(true); setNotice(null);
    try {
      const r = await action();
      if (!r.ok) { setNotice({ kind: 'error', text: errorText(r) }); return false; }
      await reload(keepDraft);
      const pending = ((r.domains as DomainStatus[] | undefined) ?? []).filter(d => d.state !== 'active');
      setNotice(pending.length ? { kind: 'error', text: `${okText} Falta para o endereço abrir: ${pending.map(d => d.records.length ? d.records.map(x => `no DNS, criar ${x.type} ${x.name} → ${x.value}`).join('; ') : `${d.name}: ${d.detail ?? 'aguardando a Vercel'}`).join('; ')}.` } : { kind: 'ok', text: okText });
      return true;
    } finally { setBusy(false); }
  }

  const saveStore = () => draft && run(() => digitalStoreSave({ ...draft, whatsapp: draft.whatsapp.replace(/\D/g, '') }), 'Loja salva.', false);

  const view: StoreView | null = useMemo(() => {
    if (!data || !draft) return null;
    const base = parseStoreView(data);
    return {
      ...base, store_name: draft.store_name || base.store_name, template: draft.template, theme: draft.theme, content: draft.content,
      delivery_enabled: draft.delivery_enabled, pickup_enabled: draft.pickup_enabled,
      products: base.products.filter(p => p.active && (draft.show_out_of_stock || p.stock > 0)),
      categories: base.categories.filter(c => c.active), banners: base.banners.filter(b => b.active),
    };
  }, [data, draft]);

  if (loadError) return <div className={styles.blocked}><h3>Varejo Digital indisponível</h3><p>{loadError}</p></div>;
  if (!data || !draft || !view) return <div className={styles.loading}>Carregando a loja...</div>;

  const mainDomain = str(data.main_domain);
  const autoAddress = platformAddress(draft.slug, mainDomain);
  const openUrl = draft.custom_domain ? `https://${draft.custom_domain}` : autoAddress ? `https://${autoAddress}` : `/loja/${draft.slug}`;
  const theme = resolveTheme(draft.template, draft.theme);
  const setTheme = (patch: Partial<StoreTheme>) => setDraft(d => d && ({ ...d, theme: { ...d.theme, ...patch } }));
  const setContent = (patch: Partial<StoreContent>) => setDraft(d => d && ({ ...d, content: { ...d.content, ...patch } }));
  const set = (patch: Partial<Draft>) => setDraft(d => d && ({ ...d, ...patch }));
  // Recomendados: o modelo do segmento primeiro, depois os outros do mesmo nicho.
  const suggested = nicheTemplate(niche.niche, niche.segment);
  const forNiche = STORE_TEMPLATES.filter(t => t.id === suggested || t.niches.includes(niche.niche)).sort((a, b) => Number(b.id === suggested) - Number(a.id === suggested));
  const filter: TemplateFilter = templateFilter ?? (forNiche.length ? 'nicho' : 'todos');
  const templates = filter === 'nicho' ? forNiche : filter === 'todos' ? STORE_TEMPLATES : STORE_TEMPLATES.filter(t => t.group === filter);
  const copy = storeCopy(draft.template, {});
  const dirty = JSON.stringify(toDraft(data)) !== JSON.stringify(draft);

  return <div className={styles.page}>
    <div className={styles.top}>
      <nav className={styles.nav} aria-label="Seções do Varejo Digital">
        {TABS.map(t => <button type="button" key={t.id} className={tab === t.id ? styles.navOn : ''} onClick={() => setTab(t.id)}>
          {t.label}{t.id === 'pedidos' && rows(data.orders).filter(o => str(o.status) === 'open').length > 0 && <b>{rows(data.orders).filter(o => str(o.status) === 'open').length}</b>}
        </button>)}
      </nav>
      <div className={styles.topActions}>
        <span className={draft.published ? styles.live : styles.offline}>{draft.published ? 'Publicada' : 'Não publicada'}</span>
        <a className={styles.btnLight} href={openUrl} target="_blank" rel="noopener noreferrer">Abrir loja ↗</a>
        {(tab === 'loja' || tab === 'aparencia') && <button type="button" className={styles.btnMain} disabled={busy || !dirty} onClick={() => void saveStore()}>{busy ? 'Salvando...' : dirty ? 'Salvar alterações' : 'Tudo salvo'}</button>}
      </div>
    </div>
    {notice && <p className={notice.kind === 'ok' ? styles.ok : styles.err} role="status">{notice.text}</p>}

    {tab === 'loja' && <div className={styles.cols}>
      <section className={styles.card}>
        <h3>Dados da loja</h3>
        <label className={styles.check}><input type="checkbox" checked={draft.published} onChange={e => set({ published: e.target.checked })} /><span><b>Loja publicada</b><small>Desligada, o endereço mostra &quot;loja não encontrada&quot;.</small></span></label>
        <div className={styles.form2}>
          <label>Nome da loja<input value={draft.store_name} onChange={e => set({ store_name: e.target.value })} maxLength={80} /></label>
          <label>WhatsApp que recebe os pedidos<input value={formatPhone(draft.whatsapp)} onChange={e => set({ whatsapp: e.target.value })} placeholder="(11) 99999-9999" inputMode="tel" /></label>
          <label>Tabela de preços da loja<select value={draft.price_table_id} onChange={e => set({ price_table_id: e.target.value })}>
            <option value="">Tabela padrão vigente</option>
            {rows(data.price_tables).map(t => <option key={str(t.id)} value={str(t.id)}>{str(t.name)}</option>)}
          </select></label>
        </div>
        <label className={styles.check}><input type="checkbox" checked={draft.delivery_enabled} onChange={e => set({ delivery_enabled: e.target.checked })} /><span><b>Entrega</b><small>Pede endereço no carrinho.</small></span></label>
        <label className={styles.check}><input type="checkbox" checked={draft.pickup_enabled} onChange={e => set({ pickup_enabled: e.target.checked })} /><span><b>Retirada na loja</b></span></label>
        <label className={styles.check}><input type="checkbox" checked={draft.show_out_of_stock} onChange={e => set({ show_out_of_stock: e.target.checked })} /><span><b>Mostrar produtos esgotados</b><small>Aparecem com o selo &quot;Esgotado&quot;, sem botão de compra.</small></span></label>
      </section>
      <section className={styles.card}>
        <h3>Endereço da loja</h3>
        <label>Endereço automático (subdomínio)
          <span className={styles.suffix}><input value={draft.slug} onChange={e => set({ slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })} maxLength={63} /><em>{mainDomain ? platformAddress('x', mainDomain).slice(1) : '.domínio principal'}</em></span>
        </label>
        <p className={styles.hint}>{autoAddress ? <>Sua loja: <a href={`https://${autoAddress}`} target="_blank" rel="noopener noreferrer"><b>{autoAddress}</b></a></> : 'O domínio principal ainda não foi definido no ThorControl.'} Também abre em <Link href={`/loja/${draft.slug}`} target="_blank"><b>/loja/{draft.slug}</b></Link>.</p>
        <label>Domínio próprio <em>(opcional)</em><input value={draft.custom_domain} onChange={e => set({ custom_domain: e.target.value })} placeholder="www.minhaloja.com.br" /></label>
        <div className={styles.dns}>
          <b>Como ligar o domínio próprio</b>
          <ol>
            <li>No provedor do domínio (Registro.br, GoDaddy…), crie um registro <code>CNAME</code> de <code>www</code> para <code>cname.vercel-dns.com</code>. Para o domínio sem www, use um registro <code>A</code> para <code>76.76.21.21</code>.</li>
            <li>Salve o domínio aqui. Ele é cadastrado na Vercel, que emite o certificado HTTPS; se faltar algo no DNS, o aviso aparece ao salvar.</li>
            <li>A propagação do DNS pode levar algumas horas.</li>
          </ol>
        </div>
      </section>
    </div>}

    {tab === 'aparencia' && <div className={styles.design}>
      <div className={styles.designSide}>
        <section className={styles.card}>
          <h3>Modelos de loja</h3>
          <div className={styles.chips} role="group" aria-label="Filtrar modelos">
            {TEMPLATE_FILTERS.filter(f => f.id !== 'nicho' || forNiche.length > 0).map(f => <button type="button" key={f.id} aria-pressed={filter === f.id} onClick={() => setTemplateFilter(f.id)}>{f.label}</button>)}
          </div>
          {filter === 'nicho' && <p className={styles.hint}>Sugestões para {nicheLabel(niche.niche, niche.segment)}.</p>}
          <div className={styles.templates}>
            {templates.map(t => <button type="button" key={t.id} className={`${styles.template} ${draft.template === t.id ? styles.templateOn : ''}`} onClick={() => set({ template: t.id, theme: {} })} aria-pressed={draft.template === t.id}>
              <span className={styles.swatch} style={{ background: `linear-gradient(120deg, ${t.theme.heroFrom}, ${t.theme.heroTo})`, borderColor: t.theme.accent }}>
                <i style={{ background: t.theme.accent }} /><i style={{ background: t.theme.surface }} /><i style={{ background: t.theme.background }} />
              </span>
              <b>{t.name}</b><small>{t.description}</small>
            </button>)}
          </div>
        </section>
        <section className={styles.card}>
          <div className={styles.cardHead}><h3>Cores, fontes e formato</h3><button type="button" className={styles.btnLight} onClick={() => set({ theme: {} })} disabled={!Object.keys(draft.theme).length}>Voltar ao padrão do template</button></div>
          <div className={styles.colors}>
            {COLOR_FIELDS.map(c => <label key={c.key}><input type="color" value={String(theme[c.key])} onChange={e => setTheme({ [c.key]: e.target.value })} /><span>{c.label}</span></label>)}
          </div>
          <div className={styles.form2}>
            <label>Fonte dos títulos<select value={theme.headingFont} onChange={e => setTheme({ headingFont: e.target.value })}>{STORE_FONTS.map(f => <option key={f}>{f}</option>)}</select></label>
            <label>Fonte do texto<select value={theme.bodyFont} onChange={e => setTheme({ bodyFont: e.target.value })}>{STORE_FONTS.map(f => <option key={f}>{f}</option>)}</select></label>
            <label className={styles.full}>Formato da página<select value={theme.layout} onChange={e => setTheme({ layout: e.target.value as StoreTheme['layout'] })}>{PAGE_LAYOUTS.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}</select></label>
            <label>Topo da página<select value={theme.hero} onChange={e => setTheme({ hero: e.target.value as StoreTheme['hero'] })}>{HERO_LAYOUTS.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}</select></label>
            <label>Cartões de produto<select value={theme.card} onChange={e => setTheme({ card: e.target.value as StoreTheme['card'] })}>{CARD_STYLES.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}</select></label>
            <label>Cabeçalho<select value={theme.header} onChange={e => setTheme({ header: e.target.value as StoreTheme['header'] })}>{HEADER_STYLES.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}</select></label>
            <label>Cantos arredondados: {theme.radius}px<input type="range" min={0} max={32} value={theme.radius} onChange={e => setTheme({ radius: Number(e.target.value) })} /></label>
          </div>
        </section>
        <section className={styles.card}>
          <h3>Textos</h3>
          <div className={styles.form2}>
            <label className={styles.full}>Faixa de aviso no topo <em>(opcional)</em><input value={draft.content.announcement ?? ''} onChange={e => setContent({ announcement: e.target.value })} placeholder="Entregamos no seu bairro | Peça pelo WhatsApp" maxLength={240} /><small>Para passar vários avisos, separe com |</small></label>
            <label className={styles.full}>Título principal<input value={draft.content.headline ?? ''} onChange={e => setContent({ headline: e.target.value })} placeholder={copy.headline} maxLength={90} /></label>
            <label className={styles.full}>Subtítulo<textarea rows={2} value={draft.content.subtitle ?? ''} onChange={e => setContent({ subtitle: e.target.value })} placeholder={copy.subtitle} maxLength={240} /></label>
            <label>Botão principal<input value={draft.content.cta ?? ''} onChange={e => setContent({ cta: e.target.value })} placeholder="Ver produtos" maxLength={30} /></label>
            <label>Rodapé<input value={draft.content.footer ?? ''} onChange={e => setContent({ footer: e.target.value })} placeholder="CNPJ, endereço ou horário" maxLength={160} /></label>
            <label className={styles.full}>Sobre a loja<textarea rows={3} value={draft.content.about ?? ''} onChange={e => setContent({ about: e.target.value })} maxLength={500} /></label>
            <label>Horário de atendimento<input value={draft.content.hours ?? ''} onChange={e => setContent({ hours: e.target.value })} placeholder="Seg a sáb, 8h às 18h" maxLength={80} /></label>
            <label>Endereço<input value={draft.content.address ?? ''} onChange={e => setContent({ address: e.target.value })} placeholder="Rua, número e bairro" maxLength={140} /></label>
            <label>Instagram<input value={draft.content.instagram ?? ''} onChange={e => setContent({ instagram: e.target.value })} placeholder="@sualoja" maxLength={120} /></label>
            <label>Facebook<input value={draft.content.facebook ?? ''} onChange={e => setContent({ facebook: e.target.value })} placeholder="sualoja" maxLength={120} /></label>
          </div>
          <p className={styles.hint}>Horário, endereço e redes sociais aparecem na vitrine completa e no cardápio. Modelo atual: <b>{findTemplate(draft.template).name}</b>. As mudanças aparecem na prévia na hora e vão para a loja ao salvar.</p>
        </section>
      </div>
      <div className={styles.mirrorCol}>
        <div className={styles.cardHead}>
          <h3>Pré-visualização</h3>
          <span className={styles.devices} role="group" aria-label="Tamanho da prévia">
            <button type="button" className={device === 'desktop' ? styles.deviceOn : ''} onClick={() => setDevice('desktop')}>Computador</button>
            <button type="button" className={device === 'mobile' ? styles.deviceOn : ''} onClick={() => setDevice('mobile')}>Celular</button>
          </span>
        </div>
        <PreviewFrame device={device}><Storefront store={view} preview /></PreviewFrame>
      </div>
    </div>}

    {tab === 'banners' && <BannersTab data={data} busy={busy} run={run} />}
    {tab === 'categorias' && <CategoriesTab data={data} busy={busy} run={run} />}
    {tab === 'produtos' && <ProductsTab data={data} busy={busy} run={run} />}
    {tab === 'pedidos' && <OrdersTab data={data} />}
  </div>;
}

type TabProps = { data: Row; busy: boolean; run: (action: () => Promise<DigitalResult>, okText: string) => Promise<boolean | undefined> };

function BannersTab({ data, busy, run }: TabProps) {
  const empty = { id: '', title: '', subtitle: '', image_url: '', link_url: '', background: '', sort: 0, active: true };
  const [form, setForm] = useState(empty);
  const banners = rows(data.banners);
  return <div className={styles.cols}>
    <section className={styles.card}>
      <h3>{form.id ? 'Editar banner' : 'Novo banner'}</h3>
      <div className={styles.form2}>
        <label className={styles.full}>Imagem (endereço https://)<input value={form.image_url} onChange={e => setForm(f => ({ ...f, image_url: e.target.value }))} placeholder="https://..." /></label>
        <label>Título<input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} maxLength={80} /></label>
        <label>Subtítulo<input value={form.subtitle} onChange={e => setForm(f => ({ ...f, subtitle: e.target.value }))} maxLength={140} /></label>
        <label>Link ao clicar<input value={form.link_url} onChange={e => setForm(f => ({ ...f, link_url: e.target.value }))} placeholder="#produtos ou https://..." /></label>
        <label>Cor de fundo (sem imagem)<input type="color" value={form.background || '#16a34a'} onChange={e => setForm(f => ({ ...f, background: e.target.value }))} /></label>
        <label>Ordem<input type="number" value={form.sort} onChange={e => setForm(f => ({ ...f, sort: num(e.target.value) }))} /></label>
        <label className={styles.check}><input type="checkbox" checked={form.active} onChange={e => setForm(f => ({ ...f, active: e.target.checked }))} /><span><b>Visível</b></span></label>
      </div>
      <p className={styles.hint}>Tamanho recomendado: 1600 × 600 px. Com mais de um banner ativo, eles passam sozinhos a cada 6 segundos e substituem o título principal. Na vitrine completa, o último banner aparece no meio da página.</p>
      <div className={styles.rowEnd}>
        {form.id && <button type="button" className={styles.btnLight} onClick={() => setForm(empty)}>Cancelar</button>}
        <button type="button" className={styles.btnMain} disabled={busy} onClick={async () => { if (await run(() => digitalBannerSave(form), form.id ? 'Banner atualizado.' : 'Banner incluído.')) setForm(empty); }}>{form.id ? 'Salvar banner' : 'Incluir banner'}</button>
      </div>
    </section>
    <section className={styles.card}>
      <h3>Banners ({banners.length})</h3>
      {banners.length === 0 ? <p className={styles.hint}>Nenhum banner. Sem banners, a loja mostra o título principal definido em Aparência.</p> : <div className={styles.list}>
        {banners.map(b => <article key={str(b.id)} className={styles.listRow}>
          <span className={styles.thumbWide} style={{ background: str(b.background) || '#e8eef0' }}>{str(b.image_url) && <img src={str(b.image_url)} alt="" />}</span>
          <span className={styles.grow}><b>{str(b.title) || 'Sem título'}</b><small>{str(b.subtitle)}{b.active === false ? ' · oculto' : ''}</small></span>
          <button type="button" className={styles.btnLight} onClick={() => setForm({ id: str(b.id), title: str(b.title), subtitle: str(b.subtitle), image_url: str(b.image_url), link_url: str(b.link_url), background: str(b.background), sort: num(b.sort), active: b.active !== false })}>Editar</button>
          <button type="button" className={styles.btnDanger} disabled={busy} onClick={() => { if (window.confirm('Excluir este banner?')) void run(() => digitalBannerSave({ id: b.id, delete: true }), 'Banner excluído.'); }}>Excluir</button>
        </article>)}
      </div>}
    </section>
  </div>;
}

function CategoriesTab({ data, busy, run }: TabProps) {
  const [name, setName] = useState('');
  const categories = rows(data.categories);
  const products = rows(data.products);
  return <div className={styles.cols}>
    <section className={styles.card}>
      <h3>Nova categoria</h3>
      <div className={styles.inline}>
        <input value={name} onChange={e => setName(e.target.value)} placeholder="Ex.: Bebidas, Promoções, Lançamentos" maxLength={60} aria-label="Nome da categoria" />
        <button type="button" className={styles.btnMain} disabled={busy || !name.trim()} onClick={async () => { if (await run(() => digitalCategorySave({ name, sort: categories.length + 1 }), 'Categoria incluída.')) setName(''); }}>Incluir</button>
      </div>
      <p className={styles.hint}>As categorias são da loja online e não mudam o cadastro de produtos do ERP. Categoria sem produto não aparece na vitrine.</p>
    </section>
    <section className={styles.card}>
      <h3>Categorias ({categories.length})</h3>
      {categories.length === 0 ? <p className={styles.hint}>Nenhuma categoria ainda.</p> : <div className={styles.list}>
        {categories.map((c, i) => <CategoryRow key={str(c.id)} category={c} index={i} prevSort={num(categories[i - 1]?.sort)} nextSort={num(categories[i + 1]?.sort)} count={products.filter(p => str(p.category_id) === str(c.id)).length} total={categories.length} busy={busy} run={run} />)}
      </div>}
    </section>
  </div>;
}

function CategoryRow({ category, index, prevSort, nextSort, count, total, busy, run }: { category: Row; index: number; prevSort: number; nextSort: number; count: number; total: number; busy: boolean; run: TabProps['run'] }) {
  const [name, setName] = useState(str(category.name));
  const save = (patch: Row, text: string) => run(() => digitalCategorySave({ id: category.id, name, sort: num(category.sort), active: category.active !== false, ...patch }), text);
  return <article className={styles.listRow}>
    <input className={styles.grow} value={name} onChange={e => setName(e.target.value)} onBlur={() => { if (name.trim() && name !== str(category.name)) void save({ name }, 'Categoria renomeada.'); }} aria-label="Nome da categoria" maxLength={60} />
    <small className={styles.counter}>{count} produto(s)</small>
    <button type="button" className={styles.btnLight} disabled={busy || index === 0} onClick={() => void save({ sort: prevSort - 1 }, 'Ordem alterada.')} aria-label="Subir">↑</button>
    <button type="button" className={styles.btnLight} disabled={busy || index === total - 1} onClick={() => void save({ sort: nextSort + 1 }, 'Ordem alterada.')} aria-label="Descer">↓</button>
    <label className={styles.check}><input type="checkbox" checked={category.active !== false} onChange={e => void save({ active: e.target.checked }, e.target.checked ? 'Categoria visível.' : 'Categoria oculta.')} /><span>Visível</span></label>
    <button type="button" className={styles.btnDanger} disabled={busy} onClick={() => { if (window.confirm('Excluir a categoria? Os produtos continuam na loja, sem categoria.')) void run(() => digitalCategorySave({ id: category.id, name, delete: true }), 'Categoria excluída.'); }}>Excluir</button>
  </article>;
}

function ProductsTab({ data, busy, run }: TabProps) {
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<Row[]>([]);
  const [searching, setSearching] = useState(false);
  const [filter, setFilter] = useState('');
  const categories = rows(data.categories);
  const products = rows(data.products);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      const r = await digitalProductSearch(q);
      setFound(r.ok ? rows(r.data) : []);
      setSearching(false);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  const results = query.trim().length < 2 ? [] : found;
  const shown = products.filter(p => !filter || str(p.name).toLowerCase().includes(filter.toLowerCase()) || str(p.sku).toLowerCase().includes(filter.toLowerCase()));
  const setProduct = (p: Row, patch: Row, text: string) => run(() => digitalProductSet({
    product_id: p.id, category_id: p.category_id ?? '', featured: Boolean(p.featured), active: p.active !== false,
    sort: num(p.sort), description: str(p.description_override ?? ''), image_url: '', ...patch,
  }), text);

  return <div className={styles.stack}>
    <section className={styles.card}>
      <h3>Incluir produtos do cadastro</h3>
      <input className={styles.bigInput} value={query} onChange={e => setQuery(e.target.value)} placeholder="Busque pelo nome, código ou código de barras" aria-label="Buscar produto do cadastro" />
      {searching && <p className={styles.hint}>Buscando...</p>}
      {results.length > 0 && <div className={styles.list}>
        {results.map(p => <article key={str(p.id)} className={styles.listRow}>
          <span className={styles.thumb}>{str(p.image_url) ? <img src={str(p.image_url)} alt="" /> : str(p.name).slice(0, 1)}</span>
          <span className={styles.grow}><b>{str(p.name)}</b><small>{str(p.sku)} · {brl(num(p.sale_price))}</small></span>
          {p.in_store ? <span className={styles.inStore}>Já está na loja</span>
            : <button type="button" className={styles.btnMain} disabled={busy} onClick={async () => { if (await run(() => digitalProductSet({ product_id: p.id }), `${str(p.name)} incluído na loja.`)) setFound(list => list.map(x => x.id === p.id ? { ...x, in_store: true } : x)); }}>Incluir</button>}
        </article>)}
      </div>}
      {query.trim().length >= 2 && !searching && results.length === 0 && <p className={styles.hint}>Nenhum produto ativo encontrado.</p>}
    </section>
    <section className={styles.card}>
      <div className={styles.cardHead}>
        <h3>Produtos na loja ({products.length})</h3>
        <input className={styles.smallInput} value={filter} onChange={e => setFilter(e.target.value)} placeholder="Filtrar" aria-label="Filtrar produtos da loja" />
      </div>
      {products.length === 0 ? <p className={styles.hint}>Nenhum produto na loja. Busque acima para incluir.</p> : <div className={styles.list}>
        {shown.map(p => <article key={str(p.id)} className={styles.listRow}>
          <span className={styles.thumb}>{str(p.image_url) ? <img src={str(p.image_url)} alt="" /> : str(p.name).slice(0, 1)}</span>
          <span className={styles.grow}><b>{str(p.name)}</b><small>{brl(num(p.price))} · estoque {num(p.stock).toLocaleString('pt-BR')}{num(p.stock) <= 0 ? ' · esgotado' : ''}</small></span>
          <select value={str(p.category_id)} onChange={e => void setProduct(p, { category_id: e.target.value }, 'Categoria alterada.')} aria-label={`Categoria de ${str(p.name)}`}>
            <option value="">Sem categoria</option>
            {categories.map(c => <option key={str(c.id)} value={str(c.id)}>{str(c.name)}</option>)}
          </select>
          <label className={styles.check}><input type="checkbox" checked={Boolean(p.featured)} onChange={e => void setProduct(p, { featured: e.target.checked }, e.target.checked ? 'Produto em destaque.' : 'Destaque removido.')} /><span>Destaque</span></label>
          <label className={styles.check}><input type="checkbox" checked={p.active !== false} onChange={e => void setProduct(p, { active: e.target.checked }, e.target.checked ? 'Produto visível.' : 'Produto oculto.')} /><span>Visível</span></label>
          <button type="button" className={styles.btnDanger} disabled={busy} onClick={() => void run(() => digitalProductSet({ product_id: p.id, remove: true }), `${str(p.name)} retirado da loja.`)}>Retirar</button>
        </article>)}
      </div>}
      <p className={styles.hint}>Preço, foto e descrição vêm do cadastro do produto e da tabela de preços da loja. O estoque é o da filial da loja.</p>
    </section>
  </div>;
}

function OrdersTab({ data }: { data: Row }) {
  const orders = rows(data.orders);
  const status: Record<string, string> = { open: 'Aberto', converted: 'Faturado', cancelled: 'Cancelado' };
  if (!orders.length) return <section className={styles.card}><h3>Pedidos da loja</h3><p className={styles.hint}>Nenhum pedido ainda. Cada pedido finalizado pelo cliente aparece aqui e em Vendas → Pedidos de Venda.</p></section>;
  return <section className={styles.card}>
    <div className={styles.cardHead}><h3>Pedidos da loja ({orders.length})</h3><Link href="/dashboard/vendas/pedidos" className={styles.btnLight}>Abrir em Pedidos de Venda →</Link></div>
    <div className={styles.tableBox}>
      <table className={styles.table}>
        <thead><tr><th>Pedido</th><th>Data</th><th>Cliente</th><th>Entrega</th><th>Itens</th><th>Total</th><th>Situação</th><th /></tr></thead>
        <tbody>{orders.map(o => {
          const d = (o.delivery && typeof o.delivery === 'object' ? o.delivery : {}) as Row;
          const phone = str(o.customer_phone).replace(/\D/g, '');
          return <tr key={str(o.id)}>
            <td><b>#{str(o.number)}</b></td>
            <td>{new Date(str(o.created_at)).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</td>
            <td>{str(o.customer_name)}<small>{formatPhone(phone)}</small></td>
            <td>{str(d.mode) === 'pickup' ? 'Retirada' : [str(d.street), str(d.number), str(d.district)].filter(Boolean).join(', ') || 'Entrega'}</td>
            <td>{num(o.items)}</td>
            <td><b>{brl(num(o.total))}</b></td>
            <td><span className={styles[`st_${str(o.status)}`] ?? ''}>{status[str(o.status)] ?? str(o.status)}</span></td>
            <td>{phone && <a className={styles.btnLight} href={`https://wa.me/${phone}?text=${encodeURIComponent(`Olá, ${str(o.customer_name).split(' ')[0]}! Sobre o seu pedido #${str(o.number)}:`)}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>
  </section>;
}
