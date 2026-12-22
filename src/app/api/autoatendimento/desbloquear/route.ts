import { cookies } from 'next/headers';
import { KIOSK_COOKIE, readJson, reply, totemRpc } from '@/lib/totem/server';

/** Confere a senha do menu de serviço. O banco trava depois de cinco erros. */
export async function POST(request: Request) {
  const kiosk = (await cookies()).get(KIOSK_COOKIE)?.value;
  if (!kiosk) return reply({ ok: false, error: 'kiosk_not_found' });
  const pin = String((await readJson(request))?.senha ?? '');
  if (!/^\d{4,8}$/.test(pin)) return reply({ ok: false, error: 'invalid_pin' });
  return reply(await totemRpc('kiosk_unlock', { p_kiosk: kiosk, p_pin: pin }));
}
