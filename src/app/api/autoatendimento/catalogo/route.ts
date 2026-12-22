import { cookies } from 'next/headers';
import { isUuid, KIOSK_COOKIE, reply, totemRpc } from '@/lib/totem/server';

export async function GET(request: Request) {
  const kiosk = (await cookies()).get(KIOSK_COOKIE)?.value;
  if (!kiosk) return reply({ ok: false, error: 'kiosk_not_found' });
  const after = new URL(request.url).searchParams.get('depois');
  const catalog = await totemRpc('kiosk_catalog', { p_kiosk: kiosk, p_after: isUuid(after) ? after : null });
  // Versão publicada: o totem compara com a dele e se atualiza.
  return reply({ ...catalog, versao: process.env.VERCEL_GIT_COMMIT_SHA ?? '' });
}
