/** Regras do totem, sem tela e sem rede. Testadas em tests/totem-rules.test.mjs. */

export type TotemProduct = {
  id: string; product_code: number | null; sku: string | null; name: string; unit: string; fractional: boolean;
  category: string | null; image_url: string | null; image_version: string | null; barcodes: string[]; price: number; stock: number;
};
export type CartLine = { product_id: string; name: string; sku: string; unit: string; quantity: number; price: number; discount: number };
export type TotemPayment = { method: string; label: string; amount: number; brand?: string; acquirer?: string; installments?: number; interest?: number };
export type QueuedSale = {
  id: string; staffId: string; createdAt: string; offline: boolean;
  status: 'pending' | 'rejected' | 'sent';
  error?: string; saleId?: string; saleNumber?: string; sentAt?: string;
  payload: Record<string, unknown>;
  lines: CartLine[]; subtotal: number; discount: number; total: number; change: number; payment: string; customer: string; document: string;
  orderId?: string;
};

export const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
export const num = (v: unknown) => { const n = Number(v ?? 0); return Number.isFinite(n) ? n : 0; };
export const money = (v: unknown) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(num(v));
export const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const plain = (v: unknown) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
export const qtyText = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 3 });

/**
 * Sem internet só entra o que o operador confirma na hora: dinheiro e a maquininha própria.
 * PIX, crédito da loja, vales e venda a prazo dependem de consulta e ficam bloqueados.
 */
export const OFFLINE_METHODS = new Set(['cash', 'debit_card', 'credit_card']);
/** O autoatendimento nunca oferece crédito da loja, vale nem venda a prazo. O banco também recusa. */
export const SELF_SERVICE_METHODS = new Set(['cash', 'pix', 'debit_card', 'credit_card']);

export function methodBlocked(code: string, ctx: { online: boolean; selfOrder: boolean }): string {
  if (ctx.selfOrder && !SELF_SERVICE_METHODS.has(code)) return 'Pedido do autoatendimento não aceita esta forma.';
  if (code === 'store_credit_voucher') return 'O Vale Crédito só pode ser usado no ThorPDV.';
  if (!ctx.online && !OFFLINE_METHODS.has(code)) return 'Precisa de internet.';
  return '';
}

/** Saldo do último catálogo menos o que já foi vendido aqui e ainda não chegou ao servidor. */
export function availableStock(product: Pick<TotemProduct, 'id' | 'stock'>, queue: QueuedSale[]) {
  let left = num(product.stock);
  for (const sale of queue) {
    if (sale.status === 'sent') continue;
    for (const line of sale.lines) if (line.product_id === product.id) left -= line.quantity;
  }
  return Math.round(left * 10000) / 10000;
}

/** Leitor ou digitação: código de barras, SKU ou código interno exatos. */
export function findByCode(products: TotemProduct[], raw: string) {
  const code = raw.trim().toLowerCase();
  if (!code) return undefined;
  return products.find(p => p.barcodes.some(b => b.toLowerCase() === code))
    ?? products.find(p => (p.sku ?? '').toLowerCase() === code)
    ?? products.find(p => String(p.product_code ?? '') === code);
}

export function filterProducts(products: TotemProduct[], search: string, category: string) {
  const words = plain(search).split(/\s+/).filter(Boolean);
  return products.filter(p => {
    if (category && (p.category ?? 'Outros') !== category) return false;
    if (!words.length) return true;
    const text = `${plain(p.name)} ${plain(p.sku)} ${p.product_code ?? ''} ${p.barcodes.join(' ')}`;
    return words.every(w => text.includes(w));
  });
}

export const subtotalOf = (lines: CartLine[]) => round2(lines.reduce((s, l) => s + round2(l.quantity * l.price) - l.discount, 0));

/** O caixa precisa ter sido aberto hoje. Sem internet vale a última situação conhecida. */
export function cashState(cash: { business_date?: string } | null | undefined, today = localDay()): 'open' | 'expired' | 'none' {
  if (!cash) return 'none';
  return String(cash.business_date ?? '').slice(0, 10) === today ? 'open' : 'expired';
}

/** Falha passageira: a venda continua na fila e o totem tenta de novo sozinho. */
export function isTransient(code: string | undefined, status = 0) {
  if (!code) return true; // sem código do banco = não chegou lá
  return status >= 500 || /^(08|53|57|40|55P03|PGRST0|PGRST202)/.test(code);
}

const ERRORS: Record<string, string> = {
  invalid_session: 'Sua sessão terminou. Entre de novo para enviar.',
  cash_not_open: 'Seu caixa não está aberto. Abra o caixa e envie de novo.',
  cash_day_expired: 'Seu caixa é de outro dia. Feche-o, abra o de hoje e envie de novo.',
  pdv_operator_not_linked: 'Seu usuário não está vinculado a um operador de caixa.',
  totem_other_operator: 'Esta venda é de outro operador. Ela será enviada quando ele entrar.',
  migration_missing: 'O banco ainda não tem o totem. Aplique a migração 20261226100000_totem_and_self_service.sql.',
  invalid_consumer_document: 'CPF ou CNPJ inválido.',
  nfce_consumer_document_required: 'NFC-e a partir de R$ 10.000,00 exige o CPF ou CNPJ.',
  nfce_amount_requires_nfe: 'NFC-e não é permitida a partir de R$ 200.000,00. Emita uma NF-e.',
  payment_method_not_enabled: 'Esta forma de pagamento foi desativada em Opções de Vendas.',
  card_brand_required_or_not_enabled: 'A bandeira do cartão não está ativa em Opções de Vendas.',
  card_acquirer_required_or_not_enabled: 'A credenciadora do cartão não está ativa em Opções de Vendas.',
  credit_installment_not_enabled: 'Esta quantidade de parcelas não está ativa em Opções de Vendas.',
  term_sale_requires_customer: 'Venda a prazo exige um cliente cadastrado.',
  payment_term_not_found_or_inactive: 'Este plano a prazo não está mais ativo.',
  store_credit_requires_customer: 'Crédito da loja exige um cliente cadastrado.',
  insufficient_store_credit: 'O cliente não tem crédito da loja suficiente.',
  insufficient_stock: 'O estoque não é mais suficiente para esta venda.',
  self_service_order_not_open: 'Este pedido já foi recebido ou cancelado.',
  self_service_payment_not_allowed: 'Pedido do autoatendimento não aceita desconto, venda a prazo nem crédito da loja.',
  module_disabled: 'O Autoatendimento está desligado para esta empresa.',
};
export function saleErrorText(raw: unknown) {
  const code = String(raw ?? '');
  const changed = /totem_total_changed:server=([\d.]+),totem=([\d.]+)/.exec(code);
  if (changed) return `O preço mudou: no totem deu ${money(changed[2])} e hoje dá ${money(changed[1])}. Refaça a venda com o preço atual.`;
  const limit = /insufficient_crediario_credit:available=([\d.-]+),required=([\d.-]+)/.exec(code);
  if (limit) return `Limite de crediário insuficiente. Disponível: ${money(limit[1])}. Necessário: ${money(limit[2])}.`;
  return ERRORS[code] ?? `Não foi possível gravar a venda (${code || 'erro'}).`;
}
