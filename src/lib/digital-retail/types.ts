import type { StoreContent } from './templates';

export type StoreCategory = { id: string; name: string; sort: number; active: boolean };
export type StoreBanner = { id: string; title: string; subtitle: string; image_url: string; link_url: string; background: string; sort: number; active: boolean };
export type StoreProduct = {
  id: string; name: string; sku: string; unit: string; category_id: string | null; description: string; image_url: string;
  price: number; base_price: number; stock: number; featured: boolean; active: boolean; sort: number;
};

/** O que a vitrine precisa para desenhar a loja (vem de digital_store_public ou do rascunho do editor). */
export type StoreView = {
  store_name: string; slug: string; whatsapp: string; template: string; theme: Record<string, unknown>; content: StoreContent;
  show_out_of_stock: boolean; delivery_enabled: boolean; pickup_enabled: boolean;
  categories: StoreCategory[]; banners: StoreBanner[]; products: StoreProduct[];
};

export type OrderPayload = {
  customer: { name: string; phone: string; document?: string };
  delivery: { mode: 'delivery' | 'pickup'; postal_code?: string; street?: string; number?: string; complement?: string; district?: string; city?: string; state?: string; reference?: string };
  payment_method?: string;
  notes?: string;
  items: { product_id: string; quantity: number }[];
};

export type OrderResult =
  | { ok: true; number: number; total: number; whatsapp: string; mode: 'delivery' | 'pickup'; items: { name: string; quantity: number; price: number; total: number }[] }
  | { ok: false; error: string; name?: string; available?: number };

const str = (v: unknown) => (v === null || v === undefined ? '' : String(v));
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const rows = (v: unknown) => (Array.isArray(v) ? v : []) as Record<string, unknown>[];

export function parseStoreView(data: unknown): StoreView {
  const d = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  return {
    store_name: str(d.store_name) || 'Minha Loja',
    slug: str(d.slug),
    whatsapp: str(d.whatsapp),
    template: str(d.template),
    theme: (d.theme && typeof d.theme === 'object' ? d.theme : {}) as Record<string, unknown>,
    content: (d.content && typeof d.content === 'object' ? d.content : {}) as StoreContent,
    show_out_of_stock: Boolean(d.show_out_of_stock),
    delivery_enabled: d.delivery_enabled !== false,
    pickup_enabled: d.pickup_enabled !== false,
    categories: rows(d.categories).map(c => ({ id: str(c.id), name: str(c.name), sort: num(c.sort), active: c.active !== false })),
    banners: rows(d.banners).map(b => ({ id: str(b.id), title: str(b.title), subtitle: str(b.subtitle), image_url: str(b.image_url), link_url: str(b.link_url), background: str(b.background), sort: num(b.sort), active: b.active !== false })),
    products: rows(d.products).map(p => ({
      id: str(p.id), name: str(p.name), sku: str(p.sku), unit: str(p.unit) || 'UN', category_id: p.category_id ? str(p.category_id) : null,
      description: str(p.description), image_url: str(p.image_url), price: num(p.price), base_price: num(p.base_price),
      stock: num(p.stock), featured: Boolean(p.featured), active: p.active !== false, sort: num(p.sort),
    })),
  };
}

export const ORDER_ERRORS: Record<string, string> = {
  store_not_found: 'Esta loja não está disponível no momento.',
  store_without_whatsapp: 'A loja ainda não configurou o WhatsApp de atendimento.',
  customer_name_required: 'Informe seu nome completo.',
  customer_phone_invalid: 'Informe um WhatsApp válido, com DDD.',
  customer_document_invalid: 'O CPF/CNPJ informado não é válido.',
  invalid_delivery_mode: 'Escolha entrega ou retirada.',
  delivery_address_required: 'Preencha rua, número, bairro e cidade para a entrega.',
  cart_empty: 'Seu carrinho está vazio.',
  cart_too_large: 'O carrinho tem itens demais. Divida em dois pedidos.',
  invalid_quantity: 'Há uma quantidade inválida no carrinho.',
  product_unavailable: 'Um produto do carrinho não está mais disponível.',
  insufficient_stock: 'Estoque insuficiente para um dos produtos.',
  too_many_orders: 'Você enviou muitos pedidos em pouco tempo. Aguarde alguns minutos.',
};

export const PAYMENT_CHOICES = ['PIX', 'Dinheiro', 'Cartão de crédito', 'Cartão de débito'] as const;

export const brl = (value: number) => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** Texto da mensagem do WhatsApp, com o número do pedido. */
export function whatsappMessage(storeName: string, result: Extract<OrderResult, { ok: true }>, payload: OrderPayload) {
  const d = payload.delivery;
  const lines = [
    `Olá! Acabei de fazer o pedido *#${result.number}* na ${storeName}.`,
    '',
    ...result.items.map(i => `• ${i.quantity.toLocaleString('pt-BR')}x ${i.name} — ${brl(i.total)}`),
    '',
    `*Total: ${brl(result.total)}*`,
    result.mode === 'delivery'
      ? `Entrega: ${[d.street, d.number].filter(Boolean).join(', ')}${d.complement ? ` (${d.complement})` : ''} — ${d.district}, ${d.city}${d.state ? `/${d.state.toUpperCase()}` : ''}${d.postal_code ? ` · CEP ${d.postal_code}` : ''}`
      : 'Retirada na loja',
    payload.payment_method ? `Pagamento: ${payload.payment_method}` : '',
    `Nome: ${payload.customer.name}`,
    payload.notes ? `Observação: ${payload.notes}` : '',
  ];
  return lines.filter((line, index) => line !== '' || (index > 0 && lines[index - 1] !== '')).join('\n').trim();
}

export function whatsappUrl(phone: string, text: string) {
  return `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
}
