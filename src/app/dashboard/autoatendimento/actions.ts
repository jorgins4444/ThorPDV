'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { SESSION_COOKIE, totemRpc } from '@/lib/totem/server';

async function call(name: string, args: Record<string, unknown> = {}) {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) redirect('/login');
  return totemRpc(name, { p_token: token, ...args });
}
export async function selfServiceGet() { return call('erp_self_service_get'); }
export async function selfServiceSettingsSave(payload: Record<string, unknown>) { return call('erp_self_service_settings_save', { p_payload: payload }); }
export async function selfServiceKioskSave(payload: Record<string, unknown>) { return call('erp_self_service_kiosk_save', { p_payload: payload }); }
export async function selfServiceOrderCancel(id: string) { return call('erp_self_service_order_cancel', { p_order: id }); }

/* Produtos do totem. A marcação é a mesma do cadastro (products.self_service). */
const products = async (args: Record<string, unknown>) => missing(await call('erp_self_service_products', args));
/** Diz qual migração falta: o módulo pode estar no banco sem esta parte. */
function missing<T extends { error?: string }>(r: T): T { return r.error === 'migration_missing' ? { ...r, error: 'products_migration_missing' } : r; }
export async function selfServiceProducts(search: string, show: string, group: string, limit: number, offset: number) {
  return products({ p_search: search.trim() || null, p_show: show, p_group: group || null, p_limit: limit, p_offset: offset });
}
export async function selfServiceProductIds(search: string, show: string, group: string) {
  return products({ p_search: search.trim() || null, p_show: show, p_group: group || null, p_ids_only: true });
}
export async function selfServiceProductsSet(ids: string[], allow: boolean) { return missing(await call('erp_product_self_service_set', { p_product_ids: ids, p_allow: allow })); }
