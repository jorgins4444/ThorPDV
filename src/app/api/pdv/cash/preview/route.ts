import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { addCashCardInterest } from '@/lib/pdv-card-interest';

export const runtime = 'nodejs';

function bearer(request: Request) {
  const value = request.headers.get('authorization') ?? '';
  return value.toLowerCase().startsWith('bearer ') ? value.slice(7).trim() : '';
}

export async function POST(request: Request) {
  const token = bearer(request);
  if (!token) return NextResponse.json({ ok: false, error: 'device_token_required' }, { status: 401 });
  const body = await request.json().catch(() => ({})) as { cashOpenEventId?: string | null };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('pdv_cash_preview_v3', {
    p_device_token: token,
    p_cash_open_event_id: body.cashOpenEventId || null,
  });
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  let result = data as { ok?: boolean; [key: string]: unknown } | null;
  if (result?.ok) {
    try { result = await addCashCardInterest(supabase, token, result); }
    catch { return NextResponse.json({ ok: false, error: 'card_interest_unavailable' }, { status: 500 }); }
  }
  return NextResponse.json(result ?? { ok: false, error: 'empty_response' }, { status: result?.ok ? 200 : 400 });
}
