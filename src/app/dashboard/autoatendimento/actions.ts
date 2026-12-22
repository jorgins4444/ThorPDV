'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { authorizeNfceDocument } from '@/lib/fiscal/thorfiscal';
import { SESSION_COOKIE, totemRpc } from '@/lib/totem/server';

async function call(name: string, args: Record<string, unknown> = {}) {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) redirect('/login');
  return totemRpc(name, { p_token: token, ...args });
}
/** Diz qual migração falta: o módulo pode estar no banco sem as partes mais novas. */
async function newer(name: string, args: Record<string, unknown>, error: string) {
  const r = await call(name, args);
  return r.error === 'migration_missing' ? { ...r, error } : r;
}
const manager = (name: string, args: Record<string, unknown>) => newer(name, args, 'manager_migration_missing');

export async function selfServiceGet() { return call('erp_self_service_get'); }
export async function selfServiceSettingsSave(payload: Record<string, unknown>) { return call('erp_self_service_settings_save', { p_payload: payload }); }
export async function selfServiceKioskSave(payload: Record<string, unknown>) { return call('erp_self_service_kiosk_save', { p_payload: payload }); }
export async function selfServiceKioskCommand(id: string, action: 'block' | 'unblock' | 'restart' | 'refresh') { return manager('erp_self_service_kiosk_command', { p_kiosk: id, p_action: action }); }
export async function selfServiceOrderCancel(id: string) { return call('erp_self_service_order_cancel', { p_order: id }); }
export async function selfServiceReport(from: string, to: string) { return manager('erp_self_service_report', { p_from: from, p_to: to }); }

/* Caixa próprio do totem. O fechamento usa a mesma conferência dos outros caixas. */
const cash = (name: string, args: Record<string, unknown>) => newer(name, args, 'cash_migration_missing');
export async function selfServiceCash() { return cash('erp_self_service_cash', {}); }
export async function selfServiceCashOpen(kiosk: string, opening: number) { return cash('erp_self_service_cash_open', { p_kiosk: kiosk, p_opening: opening }); }

/* NFC-e do totem. */
const fiscal = (name: string, args: Record<string, unknown>) => newer(name, args, 'fiscal_migration_missing');
export async function selfServiceKioskFiscal(kiosk: string, on: boolean) { return fiscal('erp_self_service_kiosk_fiscal', { p_kiosk: kiosk, p_fiscal: on }); }
/** Emite de novo a nota que ficou pendente, com o mesmo número. */
export async function selfServiceNfce(order: string): Promise<Record<string, unknown> & { ok?: boolean; error?: string }> {
  const r = await fiscal('erp_self_service_nfce', { p_order: order });
  if (!r.ok || r.status === 'authorized') return r;
  const token = (await cookies()).get(SESSION_COOKIE)?.value ?? '';
  const sent = await authorizeNfceDocument(String(r.document_id), { sessionToken: token });
  return sent.ok ? { ok: true } : { ok: false, error: 'nfce_not_authorized', detail: sent.message ?? sent.error };
}

/* Categorias do totem: existem só aqui, sem mexer nos grupos do cadastro de produtos. */
export async function selfServiceCategorySave(payload: Record<string, unknown>) { return manager('erp_self_service_category_save', { p_payload: payload }); }
export async function selfServiceCategoryDelete(id: string) { return manager('erp_self_service_category_delete', { p_category: id }); }
export async function selfServiceCategorySort(ids: string[]) { return manager('erp_self_service_category_sort', { p_categories: ids }); }
export async function selfServiceCategoryProductsSet(category: string, ids: string[], add: boolean) { return manager('erp_self_service_category_products_set', { p_category: category, p_product_ids: ids, p_add: add }); }

/* Produtos do totem. A marcação é a mesma do cadastro (products.self_service). */
const products = (args: Record<string, unknown>, category: string) => newer('erp_self_service_products', category ? { ...args, p_category: category } : args, category ? 'manager_migration_missing' : 'products_migration_missing');
export async function selfServiceProducts(search: string, show: string, group: string, limit: number, offset: number, category = '') {
  return products({ p_search: search.trim() || null, p_show: show, p_group: group || null, p_limit: limit, p_offset: offset }, category);
}
export async function selfServiceProductIds(search: string, show: string, group: string, category = '') {
  return products({ p_search: search.trim() || null, p_show: show, p_group: group || null, p_ids_only: true }, category);
}
export async function selfServiceProductsSet(ids: string[], allow: boolean) { return newer('erp_product_self_service_set', { p_product_ids: ids, p_allow: allow }, 'products_migration_missing'); }
