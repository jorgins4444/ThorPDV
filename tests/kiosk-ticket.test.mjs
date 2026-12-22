import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTicket, COLUMNS, splitAmounts, wrap } from '../src/lib/totem/ticket.ts';

const ticket = over => buildTicket({ title: 'Mercado São João', number: 7, date: '22/12/2026 14:00', items: [{ name: 'Arroz', quantity: 2, price: 9.99, total: 19.98 }], total: 19.98, payments: [{ name: 'PIX', amount: 10 }, { name: 'Cartão de Crédito', amount: 9.98 }], message: 'Leve este número ao caixa.', ...over });

test('nenhuma linha do comprovante passa de 44 colunas', () => {
  const long = 'Biscoito recheado sabor chocolate com avelã embalagem econômica 500g';
  const t = ticket({ title: long, kiosk: long, customer: long, message: long + long, items: [{ name: 'x'.repeat(100), quantity: 99, price: 123456.78, total: 12222221.22 }, { name: long, quantity: 1, price: 1, total: 1 }], payments: [{ name: long, amount: 99999999.99 }] });
  for (const row of [...t.head, ...t.body]) assert.ok(row.length <= COLUMNS, `${row.length}: ${row}`);
  assert.equal(t.body.filter(r => /^x+$/.test(r)).join('').length, 100);
});
test('comprovante traz as duas formas e avisa que falta pagar', () => {
  const { body } = ticket();
  assert.ok(body.includes('PIX'.padEnd(36) + 'R$ 10,00'));
  assert.ok(body.includes('Cartão de Crédito'.padEnd(37) + 'R$ 9,98'));
  assert.ok(body.some(r => r.includes('AGUARDANDO PAGAMENTO')));
});
test('venda finalizada no totem não manda pagar no caixa', () => {
  const t = ticket({ sale: true, number: 1234, message: 'Obrigado pela compra!' });
  assert.ok(t.head.at(-1).trim() === 'VENDA');
  assert.ok(!t.body.some(r => r.includes('AGUARDANDO')));
  assert.ok(t.body.some(r => r.includes('Documento sem valor fiscal')));
});
test('forma sem valor digitado recebe o que falta, sem perder centavo', () => {
  assert.deepEqual(splitAmounts(19.99, [null, null]), { amounts: [9.99, 10], left: 0, ok: true });
  assert.deepEqual(splitAmounts(10, [null, null, null]).amounts, [3.33, 3.33, 3.34]);
  assert.deepEqual(splitAmounts(29.7, [5, null, 10.1]), { amounts: [5, 14.6, 10.1], left: 0, ok: true });
});
test('valores digitados são respeitados e a diferença aparece', () => {
  assert.deepEqual(splitAmounts(30, [10, 5, 15]), { amounts: [10, 5, 15], left: 0, ok: true });
  assert.deepEqual(splitAmounts(30, [10, 5, 10]), { amounts: [10, 5, 10], left: 5, ok: false });
  assert.deepEqual(splitAmounts(30, [20, 15, null]), { amounts: [20, 15, 0], left: -5, ok: false });
});
test('recusa forma sem valor e uma forma só', () => {
  assert.equal(splitAmounts(30, [30, null]).ok, false);
  assert.equal(splitAmounts(30, [30, 0]).ok, false);
  assert.equal(splitAmounts(30, [null]).ok, false);
  assert.equal(splitAmounts(0.02, [null, null, null]).ok, false);
});
test('texto vazio não gera linha', () => assert.deepEqual(wrap('  '), []));
