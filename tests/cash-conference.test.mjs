import { test } from 'node:test';
import assert from 'node:assert/strict';
import { conferencePayload, differenceOf, parseAmount, summarize } from '../src/lib/cash-conference.ts';

const rows = [
  { method: 'cash', name: 'Dinheiro', expected: 140, count: 1 },
  { method: 'pix', name: 'PIX', expected: 30.1, count: 1 },
  { method: 'voucher', name: 'Voucher', expected: 0, count: 0 },
  { method: 'term_sale', name: 'A prazo', expected: 40, count: 1 },
];
test('parseAmount entende o formato brasileiro', () => {
  assert.equal(parseAmount('1.234,56'), 1234.56);
  assert.equal(parseAmount('1.234'), 1234);
  assert.equal(parseAmount('12.5'), 12.5);
  assert.equal(parseAmount('0'), 0);
  for (const v of ['', ' ', '-1', 'abc', '1,2,3', '.']) assert.equal(parseAmount(v), null);
});
test('zero digitado conta; campo vazio com movimento falta', () => {
  assert.deepEqual(summarize(rows, { cash: '0' }).missing.map(r => r.method), ['pix']);
  assert.equal(differenceOf(rows[0], '0'), -140);
  assert.equal(differenceOf(rows[0], ''), null);
});
test('total ignora a venda a prazo', () => {
  const s = summarize(rows, { cash: '138', pix: '30,10' });
  assert.deepEqual([s.expected, s.counted, s.difference, s.missing.length], [170.1, 168.1, -2, 0]);
});
test('envio leva só o que foi contado', () => {
  assert.deepEqual(conferencePayload(rows, { cash: '138', pix: '30,1', term_sale: '9' }), [{ method: 'cash', counted: 138, expected: 140 }, { method: 'pix', counted: 30.1, expected: 30.1 }]);
});
