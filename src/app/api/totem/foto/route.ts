import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { isUuid, KIOSK_COOKIE, SESSION_COOKIE } from '@/lib/totem/server';

/**
 * Foto gravada no cadastro do produto. `v` muda quando a foto muda, então a imagem pode ficar guardada.
 * Com `img`, a foto de uma categoria do totem ou o logo: foto nova ganha código novo.
 */
export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const image = query.get('img');
  const id = image ?? query.get('id');
  const jar = await cookies();
  const kiosk = query.get('t') === 'a' ? jar.get(KIOSK_COOKIE)?.value ?? '' : '';
  const token = kiosk ? '' : jar.get(SESSION_COOKIE)?.value ?? '';
  if (!isUuid(id) || (!kiosk && !token)) return new Response(null, { status: 404 });
  const supabase = await createClient();
  const { data } = image
    ? await supabase.rpc('self_service_image', { p_token: token, p_kiosk: kiosk, p_image: id })
    : await supabase.rpc('totem_product_photo', { p_token: token, p_kiosk: kiosk, p_product: id });
  const match = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(String(data ?? ''));
  if (!match) return new Response(null, { status: 404 });
  return new Response(Buffer.from(match[2], 'base64'), {
    headers: { 'content-type': match[1], 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' },
  });
}
