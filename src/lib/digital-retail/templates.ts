/**
 * Varejo Digital: os 10 templates gerais de vitrine e as opções que o lojista pode editar.
 * Partem dos templates de catálogo enviados (mesmos nomes e cores) e cada um ganhou
 * estrutura, tipografia e acabamento próprios. Tudo aqui é editável na tela Aparência.
 */

import { NICHE_TEMPLATES } from './niche-templates.ts';

/** simple: página única. complete: vitrine com faixas, carrosséis e rodapé. menu: cardápio por seções. */
export type PageLayout = 'simple' | 'complete' | 'menu';
export type HeroLayout = 'split' | 'centered' | 'fullbleed' | 'editorial' | 'market' | 'promo';
export type CardStyle = 'bordered' | 'elevated' | 'flat' | 'minimal' | 'tile';
export type HeaderStyle = 'light' | 'dark' | 'accent';

export type StoreTheme = {
  accent: string;
  accentText: string;
  background: string;
  surface: string;
  text: string;
  muted: string;
  heroFrom: string;
  heroTo: string;
  heroText: string;
  headingFont: string;
  bodyFont: string;
  radius: number;
  layout: PageLayout;
  hero: HeroLayout;
  card: CardStyle;
  header: HeaderStyle;
};

export type TemplateGroup = 'varejo' | 'food' | 'servicos';
/** Textos próprios do modelo. */
export type StoreCopy = { headline: string; subtitle: string; add: string; catalog: string };

export type StoreTemplate = {
  id: string;
  name: string;
  description: string;
  kicker: string;
  group: TemplateGroup;
  /** Nichos (src/lib/niches.ts) para os quais o modelo é recomendado. */
  niches: string[];
  copy?: StoreCopy;
  theme: StoreTheme;
};

export type StoreContent = {
  headline?: string;
  subtitle?: string;
  cta?: string;
  about?: string;
  footer?: string;
  announcement?: string;
  instagram?: string;
  facebook?: string;
  address?: string;
  hours?: string;
};

/** Fontes oferecidas (Google Fonts). Só estas são carregadas na vitrine. */
export const STORE_FONTS = [
  'DM Sans', 'Inter', 'Poppins', 'Montserrat', 'Nunito', 'Raleway', 'Outfit', 'Space Grotesk', 'Archivo',
  'Oswald', 'Playfair Display', 'Lora', 'Merriweather', 'Cormorant Garamond', 'Roboto Slab',
  'Barlow', 'Fredoka', 'Rubik',
] as const;

export const PAGE_LAYOUTS: { id: PageLayout; name: string }[] = [
  { id: 'simple', name: 'Página simples' },
  { id: 'complete', name: 'Vitrine completa (faixas e carrosséis)' },
  { id: 'menu', name: 'Cardápio (lista por seção)' },
];

export const HERO_LAYOUTS: { id: HeroLayout; name: string }[] = [
  { id: 'split', name: 'Dividido (texto e destaque)' },
  { id: 'centered', name: 'Centralizado' },
  { id: 'fullbleed', name: 'Faixa larga' },
  { id: 'editorial', name: 'Editorial (título grande)' },
  { id: 'market', name: 'Mercado (categorias em destaque)' },
  { id: 'promo', name: 'Ofertas (faixas de promoção)' },
];

export const CARD_STYLES: { id: CardStyle; name: string }[] = [
  { id: 'bordered', name: 'Com borda' },
  { id: 'elevated', name: 'Com sombra' },
  { id: 'flat', name: 'Chapado' },
  { id: 'minimal', name: 'Minimalista' },
  { id: 'tile', name: 'Bloco colorido' },
];

export const HEADER_STYLES: { id: HeaderStyle; name: string }[] = [
  { id: 'light', name: 'Claro' },
  { id: 'dark', name: 'Escuro' },
  { id: 'accent', name: 'Cor de destaque' },
];

const t = (theme: Omit<StoreTheme, 'layout'>): StoreTheme => ({ layout: 'simple', ...theme });

const BASE_TEMPLATES: StoreTemplate[] = [
  {
    id: 'varejo-moderno', name: 'Varejo Moderno', kicker: 'Catálogo digital', group: 'varejo', niches: [],
    description: 'Fundo branco, tipografia forte e destaques em azul.',
    theme: t({ accent: '#2563eb', accentText: '#ffffff', background: '#fafafa', surface: '#ffffff', text: '#171717', muted: '#6b7280',
      heroFrom: '#dbeafe', heroTo: '#eff6ff', heroText: '#171717', headingFont: 'DM Sans', bodyFont: 'DM Sans', radius: 16,
      hero: 'split', card: 'bordered', header: 'light' }),
  },
  {
    id: 'supermercado', name: 'Supermercado Digital', kicker: 'Fresquinho todo dia', group: 'varejo', niches: ['mercados'],
    description: 'Verde de hortifrúti, categorias em destaque e cartões em bloco.',
    theme: t({ accent: '#15803d', accentText: '#ffffff', background: '#f4faf5', surface: '#ffffff', text: '#14261a', muted: '#5b7263',
      heroFrom: '#15803d', heroTo: '#22c55e', heroText: '#ffffff', headingFont: 'Nunito', bodyFont: 'Nunito', radius: 18,
      hero: 'market', card: 'tile', header: 'accent' }),
  },
  {
    id: 'premium-dark', name: 'Premium Dark', kicker: 'Coleção exclusiva', group: 'varejo', niches: ['joalheria'],
    description: 'Vitrine toda escura com dourado e títulos serifados.',
    theme: t({ accent: '#d4a94b', accentText: '#111111', background: '#0c0c0e', surface: '#18181b', text: '#f4f4f5', muted: '#a1a1aa',
      heroFrom: '#1f1f23', heroTo: '#0c0c0e', heroText: '#f4f4f5', headingFont: 'Playfair Display', bodyFont: 'Inter', radius: 6,
      hero: 'centered', card: 'minimal', header: 'dark' }),
  },
  {
    id: 'tech-store', name: 'Tech Store', kicker: 'Tecnologia em primeiro lugar', group: 'varejo', niches: ['tecnologia'],
    description: 'Eletrônicos com azul elétrico, faixa escura e cartões com sombra.',
    theme: t({ accent: '#06b6d4', accentText: '#04121a', background: '#f1f5f9', surface: '#ffffff', text: '#0f172a', muted: '#64748b',
      heroFrom: '#0b1220', heroTo: '#0e3a4f', heroText: '#e0f2fe', headingFont: 'Space Grotesk', bodyFont: 'Inter', radius: 14,
      hero: 'fullbleed', card: 'elevated', header: 'dark' }),
  },
  {
    id: 'moda-fashion', name: 'Moda Fashion', kicker: 'Nova coleção', group: 'varejo', niches: ['moda'],
    description: 'Editorial, tons neutros quentes e títulos elegantes.',
    theme: t({ accent: '#9a3412', accentText: '#ffffff', background: '#fbf7f2', surface: '#ffffff', text: '#1c1917', muted: '#78716c',
      heroFrom: '#f5e9e0', heroTo: '#fff7ed', heroText: '#1c1917', headingFont: 'Cormorant Garamond', bodyFont: 'Raleway', radius: 0,
      hero: 'editorial', card: 'minimal', header: 'light' }),
  },
  {
    id: 'casa-decor', name: 'Casa & Decor', kicker: 'Para o seu lar', group: 'varejo', niches: ['moveis'],
    description: 'Paleta terrosa, fundo areia e cartões chapados.',
    theme: t({ accent: '#7c5e48', accentText: '#ffffff', background: '#f7f3ee', surface: '#fffdf9', text: '#2b2420', muted: '#857669',
      heroFrom: '#e7ddd2', heroTo: '#f7f3ee', heroText: '#2b2420', headingFont: 'Lora', bodyFont: 'Nunito', radius: 12,
      hero: 'centered', card: 'flat', header: 'light' }),
  },
  {
    id: 'construcao', name: 'Construção & Ferragens', kicker: 'Material para a sua obra', group: 'varejo', niches: ['construcao'],
    description: 'Laranja forte, cabeçalho escuro e títulos condensados.',
    theme: t({ accent: '#ea580c', accentText: '#ffffff', background: '#f5f5f4', surface: '#ffffff', text: '#1c1917', muted: '#57534e',
      heroFrom: '#1c1917', heroTo: '#44403c', heroText: '#fafaf9', headingFont: 'Oswald', bodyFont: 'Inter', radius: 4,
      hero: 'fullbleed', card: 'bordered', header: 'dark' }),
  },
  {
    id: 'farmacia-bemestar', name: 'Farmácia & Bem-estar', kicker: 'Cuidado com você', group: 'varejo', niches: ['saude'],
    description: 'Verde-água acessível, cantos bem arredondados e leitura confortável.',
    theme: t({ accent: '#0f766e', accentText: '#ffffff', background: '#f3fbfa', surface: '#ffffff', text: '#133331', muted: '#5f7d7a',
      heroFrom: '#ccfbf1', heroTo: '#f0fdfa', heroText: '#133331', headingFont: 'Nunito', bodyFont: 'Nunito', radius: 22,
      hero: 'split', card: 'elevated', header: 'light' }),
  },
  {
    id: 'marketplace', name: 'Marketplace', kicker: 'Tudo em um só lugar', group: 'varejo', niches: ['distribuicao'],
    description: 'Vários departamentos, roxo vibrante e navegação por categorias coloridas.',
    theme: t({ accent: '#7c3aed', accentText: '#ffffff', background: '#f7f5ff', surface: '#ffffff', text: '#1e1b2e', muted: '#6b6880',
      heroFrom: '#7c3aed', heroTo: '#db2777', heroText: '#ffffff', headingFont: 'Poppins', bodyFont: 'Poppins', radius: 14,
      hero: 'market', card: 'elevated', header: 'accent' }),
  },
  {
    id: 'ofertas-express', name: 'Ofertas Express', kicker: 'Só hoje', group: 'varejo', niches: ['mercados'],
    description: 'Promoção em primeiro plano: alto contraste, faixas e selos de desconto.',
    theme: t({ accent: '#e11d48', accentText: '#ffffff', background: '#fff7f7', surface: '#ffffff', text: '#1f0a10', muted: '#6b4b53',
      heroFrom: '#e11d48', heroTo: '#f59e0b', heroText: '#ffffff', headingFont: 'Archivo', bodyFont: 'Montserrat', radius: 10,
      hero: 'promo', card: 'tile', header: 'accent' }),
  },
];

export const STORE_TEMPLATES: StoreTemplate[] = [...BASE_TEMPLATES, ...NICHE_TEMPLATES];

export const DEFAULT_TEMPLATE_ID = 'varejo-moderno';

export function findTemplate(id: string | null | undefined) {
  return STORE_TEMPLATES.find(item => item.id === id) ?? STORE_TEMPLATES[0];
}

const HEX = /^#[0-9a-f]{6}$/i;
const pick = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T => (allowed as readonly string[]).includes(String(value)) ? value as T : fallback;

/** Tema final: o do template, com o que o lojista alterou por cima (valores inválidos são ignorados). */
export function resolveTheme(templateId: string | null | undefined, overrides: unknown): StoreTheme {
  const base = findTemplate(templateId).theme;
  const o = (overrides && typeof overrides === 'object' ? overrides : {}) as Record<string, unknown>;
  const color = (key: keyof StoreTheme) => (typeof o[key] === 'string' && HEX.test(o[key] as string) ? o[key] as string : base[key] as string);
  return {
    accent: color('accent'), accentText: color('accentText'), background: color('background'), surface: color('surface'),
    text: color('text'), muted: color('muted'), heroFrom: color('heroFrom'), heroTo: color('heroTo'), heroText: color('heroText'),
    headingFont: pick(o.headingFont, STORE_FONTS, base.headingFont as (typeof STORE_FONTS)[number]),
    bodyFont: pick(o.bodyFont, STORE_FONTS, base.bodyFont as (typeof STORE_FONTS)[number]),
    radius: typeof o.radius === 'number' && o.radius >= 0 && o.radius <= 32 ? Math.round(o.radius) : base.radius,
    layout: pick(o.layout, PAGE_LAYOUTS.map(x => x.id), base.layout),
    hero: pick(o.hero, HERO_LAYOUTS.map(x => x.id), base.hero),
    card: pick(o.card, CARD_STYLES.map(x => x.id), base.card),
    header: pick(o.header, HEADER_STYLES.map(x => x.id), base.header),
  };
}

export function googleFontsHref(theme: StoreTheme) {
  const families = [...new Set([theme.headingFont, theme.bodyFont])]
    .map(font => `family=${font.replace(/ /g, '+')}:wght@400;600;700`);
  return `https://fonts.googleapis.com/css2?${families.join('&')}&display=swap`;
}

/** Textos que o banco grava ao criar a loja: valem como "não preenchido". */
const SEEDED = ['Encontre o que você procura.', 'Produtos selecionados, ofertas especiais e atendimento rápido pelo WhatsApp.'];

/** Tira os textos gravados na criação da loja: no editor, o campo fica vazio e mostra a sugestão do modelo. */
export function withoutSeededTexts(content: StoreContent): StoreContent {
  const next = { ...content };
  for (const key of ['headline', 'subtitle'] as const) if (SEEDED.includes(next[key]?.trim() ?? '')) delete next[key];
  return next;
}

/** Texto da loja: o do lojista, depois o do modelo, depois o geral. */
export function storeCopy(templateId: string | null | undefined, content: StoreContent) {
  const copy = findTemplate(templateId).copy;
  const own = (value: string | undefined) => (value?.trim() && !(copy && SEEDED.includes(value.trim())) ? value.trim() : '');
  return {
    headline: own(content.headline) || copy?.headline || SEEDED[0],
    subtitle: own(content.subtitle) || copy?.subtitle || SEEDED[1],
    add: copy?.add || 'Adicionar',
    catalog: copy?.catalog || 'Nosso catálogo',
  };
}

function lightness(hex: string) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Cor de destaque para usar como texto: se não dá leitura sobre o cartão (ex.: verde-limão no branco), usa a cor do texto. */
export function readableAccent(theme: StoreTheme) {
  const [a, b] = [lightness(theme.accent), lightness(theme.surface)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05) >= 3 ? theme.accent : theme.text;
}

/** Texto claro ou escuro, o que ler melhor sobre a cor. Usado nos banners sem imagem. */
export const textOn = (background: string) => (HEX.test(background) && lightness(background) > 0.2 ? '#15181e' : '#ffffff');

/** Avisos do topo: o lojista separa vários com "|". */
export const storeNotices = (content: StoreContent) => (content.announcement ?? '').split('|').map(x => x.trim()).filter(Boolean);

/** Rede social informada como @usuario ou endereço do próprio site. Outros endereços são ignorados. */
export function socialUrl(site: 'instagram' | 'facebook', value: string | undefined) {
  const user = (value ?? '').trim()
    .replace(new RegExp(`^(https?://)?(www\\.|m\\.)?${site}\\.com/`, 'i'), '')
    .replace(/^@/, '').replace(/[/?#]*(\?.*)?$/, '');
  return /^[\w.-]{1,60}$/.test(user) ? `https://www.${site}.com/${user}` : '';
}
