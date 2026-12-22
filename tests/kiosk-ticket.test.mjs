import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTicket, COLUMNS, splitTotal, wrap } from '../src/lib/totem/ticket.ts';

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
test('divisão soma o total exato e recusa valor fora ou forma repetida', () => {
  assert.deepEqual(splitTotal(19.99, 'pix', 'credit_card', 10), [{ method: 'pix', amount: 10 }, { method: 'credit_card', amount: 9.99 }]);
  for (const [a, b, v] of [['pix', 'pix', 5], ['pix', 'cash', 0], ['pix', 'cash', 19.99], ['pix', 'cash', 30], ['pix', '', 5]]) assert.equal(splitTotal(19.99, a, b, v), null);
});
test('texto vazio não gera linha', () => assert.deepEqual(wrap('  '), []));
