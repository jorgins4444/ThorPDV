import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { isTransient } from './rules';

export const SESSION_COOKIE = 'thorpdv_test_session';
export const KIOSK_COOKIE = 'thor_autoatendimento';

type Result = { ok?: boolean; error?: string; retry?: boolean; [key: string]: unknown };

/** Chama a RPC e diz se vale tentar de novo (`retry`) ou se o banco recusou de vez. */
export async function totemRpc(name: string, args: Record<string, unknown>): Promise<Result> {
  try {
    const supabase = await createClient();
    const { data, error, status } = await supabase.rpc(name, args);
    if (!error) return (data ?? { ok: false, error: 'empty_response', retry: true }) as Result;
    console.error('totem_rpc_error', { rpc: name, code: error.code, message: error.message });
    if (error.code === 'PGRST202') return { ok: false, error: 'migration_missing', retry: true };
    const retry = isTransient(error.code, status);
    return { ok: false, error: retry ? 'server_unavailable' : error.message, retry };
  } catch {
    return { ok: false, error: 'server_unavailable', retry: true };
  }
}

export const reply = (data: Result) => NextResponse.json(data, { headers: { 'cache-control': 'no-store' } });
export const isUuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);

/** Só aceita corpo JSON: um formulário de outro site não consegue enviar isso sem permissão. */
export async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  if (!request.headers.get('content-type')?.startsWith('application/json')) return null;
  const body = await request.json().catch(() => null);
  return body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : null;
}
