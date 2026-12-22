'use server';

import { createClient } from '@/lib/supabase/server';
import type { OrderPayload, OrderResult } from '@/lib/digital-retail/types';

/** Dados públicos da vitrine (só loja publicada com o módulo liberado). */
export async function digitalStorePublic(slug: string): Promise<Record<string, unknown> | null> {
  if (!/^[a-z0-9-]{1,63}$/.test(slug)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('digital_store_public', { p_slug: slug });
  if (error) { console.error('digital_store_public_error', { code: error.code, message: error.message }); return null; }
  const result = data as Record<string, unknown> | null;
  return result?.ok ? result : null;
}

/** Registra o pedido do carrinho. O servidor recalcula preço e estoque. */
export async function digitalOrderCreate(slug: string, payload: OrderPayload): Promise<OrderResult> {
  if (!/^[a-z0-9-]{1,63}$/.test(slug)) return { ok: false, error: 'store_not_found' };
  const items = Array.isArray(payload?.items) ? payload.items.slice(0, 60).map(i => ({ product_id: String(i.product_id), quantity: Number(i.quantity) })) : [];
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('digital_store_order_create', { p_slug: slug, p_payload: { ...payload, items } });
  if (error) { console.error('digital_store_order_error', { code: error.code, message: error.message }); return { ok: false, error: 'order_failed' }; }
  return data as OrderResult;
}
