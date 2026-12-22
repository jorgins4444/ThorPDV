import { cookies } from 'next/headers';
import { isUuid, KIOSK_COOKIE, rememberKiosk, reply, totemRpc } from '@/lib/totem/server';

export async function GET(request: Request) {
  const kiosk = (await cookies()).get(KIOSK_COOKIE)?.value;
  if (!kiosk) return reply({ ok: false, error: 'kiosk_not_found' });
  const query = new URL(request.url).searchParams;
  const after = query.get('depois');
  if (isUuid(after)) return reply(await totemRpc('kiosk_catalog', { p_kiosk: kiosk, p_after: after }));
  const [catalog, ping] = await Promise.all([
    totemRpc('kiosk_catalog', { p_kiosk: kiosk, p_after: null }),
    // Sinal de vida e comandos do gerenciador. Se falhar, o totem segue funcionando.
    totemRpc('kiosk_ping', { p_kiosk: kiosk, p_info: { ip: request.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? '', version: (query.get('v') ?? '').slice(0, 20) } }),
  ]);
  // Uma vez por abertura: o aparelho em uso nunca perde a ativação por prazo.
  if (catalog.ok && query.get('renovar')) await rememberKiosk(kiosk, String(catalog.kiosk ?? ''));
  // Versão publicada: o totem compara com a dele e se atualiza.
  return reply({ ...catalog, versao: process.env.VERCEL_GIT_COMMIT_SHA ?? '', comandos: ping.ok ? { reiniciar: ping.restart_at ?? '', atualizar: ping.refresh_at ?? '' } : null });
}
