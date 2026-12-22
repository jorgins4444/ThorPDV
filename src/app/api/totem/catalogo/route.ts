import { cookies } from 'next/headers';
import { isUuid, reply, SESSION_COOKIE, totemRpc } from '@/lib/totem/server';

export async function GET(request: Request) {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return reply({ ok: false, error: 'invalid_session' });
  const after = new URL(request.url).searchParams.get('depois');
  return reply(await totemRpc('erp_totem_catalog', { p_token: token, p_after: isUuid(after) ? after : null }));
}
