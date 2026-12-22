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
