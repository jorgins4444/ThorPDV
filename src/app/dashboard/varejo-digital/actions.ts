'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { syncDomains, vercelConfig } from '@/lib/vercel-domains';

const SESSION_COOKIE = 'thorpdv_test_session';
export type DigitalResult = { ok?: boolean; error?: string; [key: string]: unknown };

async function call(name: string, args: Record<string, unknown>): Promise<DigitalResult> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) redirect('/login');
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(name, { p_token: token, ...args });
  if (error) {
    console.error('digital_retail_rpc_error', { rpc: name, code: error.code, message: error.message });
    return { ok: false, error: error.code === 'PGRST202' ? 'migration_missing' : 'rpc_failed' };
  }
  return (data ?? { ok: false, error: 'empty_response' }) as DigitalResult;
}

export async function digitalStoreGet() { return call('erp_digital_store_get', {}); }
export async function digitalStoreSave(payload: Record<string, unknown>): Promise<DigitalResult> {
  const saved = await call('erp_digital_store_save', { p_payload: payload });
  const config = vercelConfig();
  if (!saved.ok || !config || payload.published !== true) return saved;
  // Os endereços vêm do banco, já validados. Se a Vercel falhar, a loja continua salva.
  const store = await call('erp_digital_store_get', {});
  if (!store.ok) return saved;
  return { ...saved, ...await syncDomains(config, [String(store.auto_address ?? ''), String(payload.custom_domain ? store.custom_domain ?? '' : '')], true) };
}
export async function digitalCategorySave(payload: Record<string, unknown>) { return call('erp_digital_category_save', { p_payload: payload }); }
export async function digitalBannerSave(payload: Record<string, unknown>) { return call('erp_digital_banner_save', { p_payload: payload }); }
export async function digitalProductSet(payload: Record<string, unknown>) { return call('erp_digital_product_set', { p_payload: payload }); }
export async function digitalProductSearch(search: string) { return call('erp_digital_product_search', { p_search: search }); }
