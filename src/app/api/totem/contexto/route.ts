import { cookies } from 'next/headers';
import { saleScreenBootstrap } from '@/app/dashboard/[...slug]/screen-bootstrap-actions';
import { reply, SESSION_COOKIE, totemRpc } from '@/lib/totem/server';

/** Operador, caixa e pedidos do autoatendimento. Com ?completo=1 traz também as formas de pagamento. */
export async function GET(request: Request) {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return reply({ ok: false, error: 'invalid_session' });
  const full = new URL(request.url).searchParams.get('completo') === '1';
  const [context, boot] = await Promise.all([
    totemRpc('erp_totem_context', { p_token: token }),
    full ? saleScreenBootstrap().catch(() => null) : null,
  ]);
  if (!context.ok || !full) return reply(context);
  if (!boot?.ok) return reply({ ok: false, error: 'server_unavailable', retry: true });
  return reply({ ...context, options: boot.salesOptions });
}
