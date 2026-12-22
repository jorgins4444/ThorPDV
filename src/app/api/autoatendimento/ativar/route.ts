import { cookies } from 'next/headers';
import { KIOSK_COOKIE, KIOSK_NAME_COOKIE, readJson, rememberKiosk, reply, totemRpc } from '@/lib/totem/server';

/** Diz se este aparelho já está gravado como totem. A página depois da última devolve só a situação, sem produtos. */
export async function GET() {
  const jar = await cookies();
  const kiosk = jar.get(KIOSK_COOKIE)?.value;
  if (!kiosk) return reply({ ok: true, gravado: false });
  const r = await totemRpc('kiosk_catalog', { p_kiosk: kiosk, p_after: 'ffffffff-ffff-4fff-bfff-ffffffffffff' });
  if (r.retry) return reply({ ok: false, error: r.error, retry: true });
  return reply({ ok: true, gravado: r.error !== 'kiosk_not_found', nome: jar.get(KIOSK_NAME_COOKIE)?.value ?? '' });
}

/** Troca o código do totem pela chave do aparelho, que fica num cookie que a página não consegue ler. */
export async function POST(request: Request) {
  const body = await readJson(request);
  const code = String(body?.codigo ?? '').slice(0, 20);
  if (!code) return reply({ ok: false, error: 'invalid_code' });
  const result = await totemRpc('kiosk_activate', { p_code: code });
  if (!result.ok || typeof result.token !== 'string') return reply({ ok: false, error: result.error, retry: result.retry });
  await rememberKiosk(result.token, String(result.name ?? ''));
  return reply({ ok: true, name: result.name });
}
