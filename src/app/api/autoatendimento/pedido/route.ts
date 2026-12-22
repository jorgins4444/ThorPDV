import { cookies } from 'next/headers';
import { isUuid, KIOSK_COOKIE, readJson, reply, totemRpc } from '@/lib/totem/server';

export async function POST(request: Request) {
  const kiosk = (await cookies()).get(KIOSK_COOKIE)?.value;
  if (!kiosk) return reply({ ok: false, error: 'kiosk_not_found' });
  const body = await readJson(request);
  if (!body || !isUuid(body.id)) return reply({ ok: false, error: 'invalid_request' });
  const items = (Array.isArray(body.items) ? body.items : []) as Record<string, unknown>[];
  const payments = Array.isArray(body.payments) ? (body.payments as Record<string, unknown>[]).slice(0, 5).map(p => ({ method: p?.method, amount: p?.amount })) : null;
  // Só estes campos seguem: preço e total são calculados no banco.
  return reply(await totemRpc('kiosk_order_create', { p_kiosk: kiosk, p_request_id: body.id, p_payload: {
    items: items.map(i => ({ product_id: i?.product_id, quantity: i?.quantity })),
    payment_method: body.payment_method, ...(payments ? { payments } : {}), customer_name: body.customer_name, consumer_document: body.consumer_document,
  } }));
}
