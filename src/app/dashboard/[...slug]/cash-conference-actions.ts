'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

type Result = { ok: boolean; error?: string; [key: string]: unknown };

async function call(name: string, args: Record<string, unknown>): Promise<Result> {
  const token = (await cookies()).get('thorpdv_test_session')?.value;
  if (!token) redirect('/login');
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(name, { p_token: token, ...args });
  if (error) return { ok: false, error: error.code === 'PGRST202' || error.code === '42883' ? 'migration_missing' : error.message };
  return (data ?? { ok: false, error: 'empty_response' }) as Result;
}

/** Sem cashId, usa o caixa aberto do próprio operador. */
export async function cashConferenceGet(cashId?: string) { return call('erp_cash_conference', { p_cash_id: cashId || null }); }
export async function cashConferenceClose(cashId: string, counted: { method: string; counted: number; expected: number }[], notes: string) {
  return call('erp_cash_conference_close', { p_cash_id: cashId || null, p_counted: counted, p_notes: notes.trim() || null });
}
