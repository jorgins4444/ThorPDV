import { danfeHtml } from '@/lib/fiscal/danfe';
import { loadFiscalDelivery } from '@/lib/fiscal/delivery';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const delivery = await loadFiscalDelivery(request, id);
  if (!delivery.ok) {
    const status = delivery.error === 'fiscal_asset_auth_required' ? 401 : delivery.error === 'document_not_found' ? 404 : 403;
    return Response.json(delivery, { status });
  }

  return new Response(await danfeHtml(delivery), {
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'private, no-store, max-age=0',
      'x-content-type-options': 'nosniff',
    },
  });
}
