import { cookies } from 'next/headers';
import { KIOSK_COOKIE, readJson, reply, totemRpc } from '@/lib/totem/server';

/** Troca o código do totem pela chave do aparelho, que fica num cookie que a página não consegue ler. */
export async function POST(request: Request) {
  const body = await readJson(request);
  const code = String(body?.codigo ?? '').slice(0, 20);
  if (!code) return reply({ ok: false, error: 'invalid_code' });
  const result = await totemRpc('kiosk_activate', { p_code: code });
  if (!result.ok || typeof result.token !== 'string') return reply({ ok: false, error: result.error, retry: result.retry });
  (await cookies()).set(KIOSK_COOKIE, result.token, { httpOnly: true, secure: true, sameSite: 'strict', path: '/', maxAge: 60 * 60 * 24 * 400 });
  return reply({ ok: true, name: result.name });
}
