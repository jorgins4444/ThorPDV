'use server';

import { erpSaleCatalogPage } from './sale-catalog-actions';
import { salesSessionCustomerSearch } from './sales-options-actions';

type Row = Record<string, unknown>;
type Found = { ok: boolean; data: Row[] };
const LIMIT = 10;

export async function orderCustomerSearch(raw: string): Promise<Found> {
  const q = String(raw ?? '').trim().slice(0, 80);
  if (!q) return { ok: true, data: [] };
  // CPF, CNPJ ou telefone digitado com pontuação: procura também só pelos números.
  const digits = /^[\d.\-/()\s+]+$/.test(q) ? q.replace(/\D/g, '') : '';
  const results = await Promise.all([q, ...(digits && digits !== q ? [digits] : [])].map(x => salesSessionCustomerSearch(x)));
  const seen = new Map<string, Row>();
  for (const r of results) for (const c of r.data) if (c.active !== false) seen.set(String(c.id), c);
  const start = q.toLocaleLowerCase('pt-BR');
  const rank = (c: Row) => String(c.name ?? '').toLocaleLowerCase('pt-BR').startsWith(start) ? 0 : 1;
  const data = [...seen.values()].sort((a, b) => rank(a) - rank(b) || String(a.name).localeCompare(String(b.name), 'pt-BR')).slice(0, LIMIT)
    .map(c => ({ id: c.id, name: c.name, document: c.document, phone: c.phone }));
  return { ok: results.some(r => r.ok), data };
}

export async function orderProductSearch(raw: string): Promise<Found> {
  const q = String(raw ?? '').trim();
  if (!q) return { ok: true, data: [] };
  const r = await erpSaleCatalogPage({ search: q, size: LIMIT });
  // Código exato primeiro: quem digita 10 quer o produto 10, não o 1010.
  const exact = (p: Row) => [p.product_code, p.sku, p.barcode].some(v => String(v ?? '').toLowerCase() === q.toLowerCase()) ? 0 : 1;
  return { ok: r.ok, data: [...r.data].sort((a, b) => exact(a) - exact(b)) };
}
