import type { createClient } from '@/lib/supabase/server';

type Client = Awaited<ReturnType<typeof createClient>>;
type Row = Record<string, unknown>;
const rows = (value: unknown) => (Array.isArray(value) ? value : []) as Row[];
const num = (value: unknown) => { const n = Number(value ?? 0); return Number.isFinite(n) ? n : 0; };
/** Função que o banco ainda não tem: a migração 20261229100000 não foi aplicada. */
const missing = (error: { code?: string }) => error.code === 'PGRST202' || error.code === '42883';

/** true/false conforme a empresa; undefined quando não deu para saber (o caixa mantém o que já tinha). */
export async function pdvChargesCardInterest(supabase: Client, token: string) {
  const { data, error } = await supabase.rpc('pdv_sales_fees', { p_device_token: token });
  if (error) return missing(error) ? false : undefined;
  return (data as Row | null)?.ok === true ? (data as Row).card_interest_to_customer === true : undefined;
}

/** Guarda os juros das vendas enviadas. Devolve false se falhou e o caixa precisa reenviar. */
export async function saveSalesCardInterest(supabase: Client, token: string, events: unknown[]) {
  const sales = rows(events).filter(e => e?.type === 'sale_completed').map(e => ({
    id: e.id,
    payments: rows((e.payload as Row | undefined)?.payments).filter(p => p?.method === 'credit_card' && num((p.metadata as Row | undefined)?.interest_amount) > 0),
  })).filter(s => s.payments.length);
  if (!sales.length) return true;
  const { data, error } = await supabase.rpc('pdv_sale_card_interest_save', { p_device_token: token, p_sales: sales });
  return error ? missing(error) : (data as Row | null)?.ok === true;
}

/** Soma os juros ao esperado em cartão de crédito da prévia do caixa. */
export async function addCashCardInterest(supabase: Client, token: string, preview: Row) {
  if (!preview.cash_session_id) return preview;
  const { data, error } = await supabase.rpc('pdv_cash_card_interest', { p_device_token: token, p_cash_id: preview.cash_session_id });
  if (error && !missing(error)) throw new Error('card_interest_unavailable');
  const interest = num((data as Row | null)?.interest);
  if (interest <= 0) return preview;
  return { ...preview, card_interest: interest, payments: rows(preview.payments).map(p => p.method === 'credit_card' ? { ...p, amount: Math.round((num(p.amount) + interest) * 100) / 100 } : p) };
}
