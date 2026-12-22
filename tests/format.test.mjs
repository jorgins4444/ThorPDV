import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  toNumber, formatMoney, formatNumber, formatQuantity, formatPercent,
  formatDate, formatDateTime, formatCpfCnpj, onlyDigits, formatText,
} from '../src/lib/format.ts';

// Intl usa espaço não separável depois de "R$"; normaliza para comparar.
const plain = (s) => s.replace(/\s/g, ' ');

test('toNumber', () => {
  assert.equal(toNumber(10), 10);
  assert.equal(toNumber('10.5'), 10.5);
  assert.equal(toNumber('1.234,56'), 1234.56);
  assert.equal(toNumber('12,5'), 12.5);
  assert.equal(toNumber(''), 0);
  assert.equal(toNumber(null), 0);
  assert.equal(toNumber(undefined), 0);
  assert.equal(toNumber('abc'), 0);
  assert.equal(toNumber(Infinity), 0);
});

test('formatMoney', () => {
  assert.equal(plain(formatMoney(1234.5)), 'R$ 1.234,50');
  assert.equal(plain(formatMoney(null)), 'R$ 0,00');
  assert.equal(plain(formatMoney('abc')), 'R$ 0,00');
  assert.equal(plain(formatMoney(-3)), '-R$ 3,00');
});

test('formatNumber, formatQuantity e formatPercent', () => {
  assert.equal(formatNumber(1234.567), '1.234,57');
  assert.equal(formatNumber(2), '2');
  assert.equal(formatQuantity(1.23456), '1,235');
  assert.equal(formatPercent(12.5), '12,5%');
});

test('formatDate e formatDateTime', () => {
  assert.equal(formatDate('2026-12-21'), '21/12/2026');
  assert.equal(formatDate(''), '—');
  assert.equal(formatDate('não é data'), '—');
  assert.equal(formatDateTime(null), '—');
  assert.match(formatDateTime('2026-12-21T14:30:00'), /^21\/12\/2026,? 14:30:00$/);
});

test('formatCpfCnpj e onlyDigits', () => {
  assert.equal(formatCpfCnpj('12345678901'), '123.456.789-01');
  assert.equal(formatCpfCnpj('12.345.678/0001-90'), '12.345.678/0001-90');
  assert.equal(formatCpfCnpj('12345678000190'), '12.345.678/0001-90');
  assert.equal(formatCpfCnpj('123'), '123');
  assert.equal(formatCpfCnpj(null), '');
  assert.equal(onlyDigits('a1b2'), '12');
});

test('formatText', () => {
  assert.equal(formatText('  x '), 'x');
  assert.equal(formatText(''), '—');
  assert.equal(formatText(null, ''), '');
});
