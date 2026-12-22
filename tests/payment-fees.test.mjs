import test from 'node:test';
import assert from 'node:assert/strict';
import { cardInterest, lateCharges } from '../src/lib/payment-fees.ts';

test('juros do cartão', () => {
  assert.equal(cardInterest(100, 3.5), 3.5);
  assert.equal(cardInterest(33.33, 2.99), 1);
  assert.equal(cardInterest(100, 0), 0);
  assert.equal(cardInterest(100, undefined), 0);
  assert.equal(cardInterest(100, -2), 0);
});

test('multa e juros por atraso', () => {
  const rules = { feePercent: 2, interestPercent: 1, graceDays: 3 };
  assert.deepEqual(lateCharges(100, rules, 3), { fee: 0, interest: 0 });
  assert.deepEqual(lateCharges(100, rules, 30), { fee: 2, interest: 1 });
  assert.deepEqual(lateCharges(100, rules, 4), { fee: 2, interest: 0.13 });
  assert.deepEqual(lateCharges(100, { ...rules, graceDays: 0 }, 0), { fee: 0, interest: 0 });
});
