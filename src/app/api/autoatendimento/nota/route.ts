import { cookies } from 'next/headers';
import QRCode from 'qrcode';
import { danfeHtml } from '@/lib/fiscal/danfe';
import type { FiscalDelivery } from '@/lib/fiscal/delivery';
import { authorizeNfceDocument } from '@/lib/fiscal/thorfiscal';
import { isUuid, KIOSK_COOKIE, readJson, reply, totemRpc } from '@/lib/totem/server';

export const runtime = 'nodejs';
/** A SEFAZ pode levar até 30 segundos para responder. */
export const maxDuration = 60;

// O banco confere que a nota é de uma venda recente deste totem.
const delivery = (kiosk: string, id: string) => totemRpc('fiscal_document_delivery', { p_access_token: kiosk, p_access_kind: 'session', p_document: id }) as Promise<FiscalDelivery>;

/** Emite a NFC-e de uma venda já gravada. `id` é o mesmo do pedido. Se falhar, a venda continua valendo e a nota fica pendente no módulo. */
export async function POST(request: Request) {
  const kiosk = (await cookies()).get(KIOSK_COOKIE)?.value;
  if (!kiosk) return reply({ ok: false, error: 'kiosk_not_found' });
  const body = await readJson(request);
  if (!body || !isUuid(body.id)) return reply({ ok: false, error: 'invalid_request' });
  const prepared = await totemRpc('kiosk_nfce_prepare', { p_kiosk: kiosk, p_request_id: body.id });
  const document = String(prepared.document_id ?? '');
  if (!prepared.ok || !prepared.ready || !isUuid(document)) return reply({ ok: false, error: 'nfce_pending' });
  if (prepared.status !== 'authorized') {
    const sent = await authorizeNfceDocument(document, { sessionToken: kiosk });
    if (!sent.ok) { console.error('kiosk_nfce_error', { document, error: sent.error, code: sent.cStat ?? sent.error_code }); return reply({ ok: false, error: 'nfce_pending' }); }
  }
  const note = await delivery(kiosk, document);
  const url = String(note.document?.qr_code_url ?? '');
  return reply({ ok: true, document, qr: url ? await QRCode.toDataURL(url, { errorCorrectionLevel: 'M', margin: 1, width: 320 }).catch(() => '') : '' });
}

/** DANFE da NFC-e para o totem imprimir. */
export async function GET(request: Request) {
  const kiosk = (await cookies()).get(KIOSK_COOKIE)?.value;
  const id = new URL(request.url).searchParams.get('id');
  const note = kiosk && isUuid(id) ? await delivery(kiosk, id) : null;
  if (!note?.ok) return new Response('Nota não encontrada.', { status: 404 });
  return new Response(await danfeHtml(note), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-store, max-age=0', 'x-content-type-options': 'nosniff' } });
}
