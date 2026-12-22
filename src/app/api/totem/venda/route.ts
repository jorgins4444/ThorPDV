import { cookies } from 'next/headers';
import { isUuid, readJson, reply, SESSION_COOKIE, totemRpc } from '@/lib/totem/server';

/** Recebe uma venda do totem. O mesmo `id` pode chegar várias vezes: o banco grava uma só. */
export async function POST(request: Request) {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return reply({ ok: false, error: 'invalid_session', retry: true });
  const body = await readJson(request);
  if (!body || !isUuid(body.id) || typeof body.payload !== 'object' || !body.payload) return reply({ ok: false, error: 'invalid_request' });
  const result = await totemRpc('erp_totem_sale_push', { p_token: token, p_request_id: body.id, p_payload: body.payload });
  // Sessão vencida ou outro operador não é problema da venda: ela espera na fila.
  return reply(result.error === 'invalid_session' || result.error === 'totem_other_operator' ? { ...result, retry: true } : result);
}
