import { test } from 'node:test';
import assert from 'node:assert/strict';
import { availableStock, cashState, filterProducts, findByCode, isTransient, methodBlocked, saleErrorText, subtotalOf } from '../src/lib/totem/rules.ts';

const product = (id, extra = {}) => ({ id, product_code: 10, sku: 'SK1', name: 'Água de Coco', unit: 'UN', fractional: false, category: null, image_url: null, image_version: null, barcodes: ['789'], price: 5, stock: 10, ...extra });
const line = (product_id, quantity, price = 1, discount = 0) => ({ product_id, quantity, price, discount, name: '', sku: '', unit: 'UN' });

test('sem internet só dinheiro e maquininha', () => {
  const off = { online: false, selfOrder: false };
  for (const m of ['cash', 'debit_card', 'credit_card']) assert.equal(methodBlocked(m, off), '');
  for (const m of ['pix', 'store_credit', 'voucher', 'other']) assert.notEqual(methodBlocked(m, off), '');
  assert.equal(methodBlocked('pix', { online: true, selfOrder: false }), '');
});
test('pedido do autoatendimento nunca aceita crédito da loja nem vale', () => {
  for (const m of ['store_credit', 'voucher', 'store_credit_voucher', 'other']) assert.notEqual(methodBlocked(m, { online: true, selfOrder: true }), '');
  assert.equal(methodBlocked('pix', { online: true, selfOrder: true }), '');
});
test('estoque desconta só o que ainda não foi enviado', () => {
  const queue = [{ status: 'pending', lines: [line('a', 2)] }, { status: 'rejected', lines: [line('a', 1), line('b', 5)] }, { status: 'sent', lines: [line('a', 4)] }];
  assert.equal(availableStock({ id: 'a', stock: 10 }, queue), 7);
});
test('código e pesquisa', () => {
  const list = [product('a', { sku: '789', barcodes: ['111'] }), product('b')];
  assert.equal(findByCode(list, ' 789 ').id, 'b');
  assert.equal(findByCode(list, ''), undefined);
  assert.equal(filterProducts(list, 'coco agua', '').length, 2);
  assert.equal(filterProducts(list, 'agua', 'Bebidas').length, 0);
});
test('caixa só vale no dia', () => {
  assert.equal(cashState({ business_date: '2026-12-22' }, '2026-12-22'), 'open');
  assert.equal(cashState({ business_date: '2026-12-21' }, '2026-12-22'), 'expired');
  assert.equal(cashState(null), 'none');
});
test('falha passageira fica na fila; recusa do banco não', () => {
  for (const c of [undefined, '', '57014', '08006', '40001', 'PGRST002', 'PGRST202']) assert.equal(isTransient(c), true);
  for (const c of ['P0001', '23505', '22P02']) assert.equal(isTransient(c), false);
  assert.equal(isTransient('P0001', 503), true);
});
test('total e mensagem de preço alterado', () => {
  assert.equal(subtotalOf([line('a', 3, 0.1), line('b', 1.255, 9.99, 1)]), 11.84);
  assert.match(saleErrorText('totem_total_changed:server=20.5,totem=19'), /19,00.*20,50/);
});
