import { test } from 'node:test';
import assert from 'node:assert/strict';
import { danfeHtml } from '../src/lib/fiscal/danfe.ts';

const note = { ok: true, document: { number: '15', series: '2', environment: 'homologation', status: 'authorized', access_key: '2'.repeat(44), qr_code_url: 'https://exemplo.test/qr?p=1' },
  issuer: { legal_name: '<b>Mercado & Cia</b>', cnpj: '11222333000181' }, branch: {}, sale: { total: 9 },
  items: [{ description: '<script>alert(1)</script>', sku: 'X', quantity: 2, unit_price: 4.5, total: 9 }], payments: [{ method: 'pix', amount: 9 }] };

test('DANFE do totem e do PDV: traz número, série, QR Code e aviso de homologação', async () => {
  const html = await danfeHtml(note);
  assert.match(html, /NFC-e nº 15/);
  assert.match(html, /data:image\/png;base64/);
  assert.match(html, /HOMOLOGAÇÃO/);
});
test('DANFE não deixa o nome do produto ou da loja virar código', async () => {
  const html = await danfeHtml(note);
  assert.ok(!html.includes('<script>alert(1)'));
  assert.ok(!html.includes('<b>Mercado'));
});
