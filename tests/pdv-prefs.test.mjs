import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultPrefs, parsePrefs, shortcutFromEvent, shortcutProblem, suggestedShortcuts } from '../src/lib/pdv-prefs.ts';

const ev = (key, code = key, mods = {}) => ({ key, code, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, ...mods });

test('shortcutFromEvent', () => {
  assert.equal(shortcutFromEvent(ev('F2')), 'F2');
  assert.equal(shortcutFromEvent(ev('1', 'Digit1', { altKey: true })), 'Alt+1');
  assert.equal(shortcutFromEvent(ev('¡', 'Digit1', { altKey: true })), 'Alt+1');
  assert.equal(shortcutFromEvent(ev('p', 'KeyP', { altKey: true })), 'Alt+P');
  assert.equal(shortcutFromEvent(ev('1', 'Digit1')), '');
  assert.equal(shortcutFromEvent(ev('q', 'KeyQ', { altKey: true, ctrlKey: true })), ''); // AltGr
  assert.equal(shortcutFromEvent(ev('F4', 'F4', { altKey: true })), ''); // fecha a janela
});

test('shortcutProblem', () => {
  const name = c => c;
  assert.equal(shortcutProblem('F2', 'pix', {}, name), '');
  assert.equal(shortcutProblem('F2', 'pix', { pix: 'F2' }, name), '');
  assert.match(shortcutProblem('F2', 'pix', { cash: 'F2' }, name), /já está em cash/);
  assert.match(shortcutProblem('F10', 'pix', {}, name), /Finalizar/);
  assert.match(shortcutProblem('', 'pix', {}, name), /Use F1/);
});

test('parsePrefs', () => {
  assert.deepEqual(parsePrefs(null), defaultPrefs());
  assert.deepEqual(parsePrefs('{quebrado'), defaultPrefs());
  const p = parsePrefs(JSON.stringify({ view: 'list', shortcuts: { pix: 'F2', cash: 'F2', debit_card: 'F5', x: 3 }, look: { cart: { size: 130, font: 'verdana' }, top: { size: 999, font: 'nada' } } }));
  assert.equal(p.view, 'list');
  assert.deepEqual(p.shortcuts, { pix: 'F2' });
  assert.deepEqual(p.look.cart, { size: 130, font: 'verdana' });
  assert.deepEqual(p.look.top, { size: 100, font: 'arial' });
});

test('suggestedShortcuts', () => {
  assert.deepEqual(suggestedShortcuts(['cash', 'pix']), { cash: 'Alt+1', pix: 'Alt+2' });
});
