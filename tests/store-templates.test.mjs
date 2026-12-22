import assert from 'node:assert/strict';
import test from 'node:test';
import { NICHES } from '../src/lib/niches.ts';
import { CARD_STYLES, HERO_LAYOUTS, PAGE_LAYOUTS, resolveTheme, socialUrl, STORE_FONTS, STORE_TEMPLATES, storeCopy, storeNotices, textOn } from '../src/lib/digital-retail/templates.ts';
import { NICHE_TEMPLATES } from '../src/lib/digital-retail/niche-templates.ts';

const ids = STORE_TEMPLATES.map(t => t.id);
const light = hex => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

test('modelos têm id único e válido, e só usam opções que existem', () => {
  assert.equal(new Set(ids).size, ids.length);
  for (const t of STORE_TEMPLATES) {
    assert.match(t.id, /^[a-z0-9-]{1,60}$/);
    assert.ok(STORE_FONTS.includes(t.theme.headingFont) && STORE_FONTS.includes(t.theme.bodyFont), t.id);
    assert.ok(PAGE_LAYOUTS.some(x => x.id === t.theme.layout) && HERO_LAYOUTS.some(x => x.id === t.theme.hero) && CARD_STYLES.some(x => x.id === t.theme.card), t.id);
    assert.deepEqual(resolveTheme(t.id, {}), t.theme);
  }
});

test('todo nicho e segmento aponta para um modelo que existe e o nicho tem modelo próprio', () => {
  for (const n of NICHES) {
    assert.ok(ids.includes(n.template), n.id);
    for (const s of n.segments) if (s.template) assert.ok(ids.includes(s.template), s.id);
    assert.ok(STORE_TEMPLATES.some(t => t.niches.includes(n.id)), n.id);
  }
  for (const t of STORE_TEMPLATES) for (const n of t.niches) assert.ok(NICHES.some(x => x.id === n), `${t.id}: ${n}`);
});

test('modelos por nicho têm contraste legível', () => {
  for (const { id, theme: t } of NICHE_TEMPLATES) {
    const check = (a, b, min, what) => assert.ok(contrast(a, b) >= min, `${id}: ${what} ${contrast(a, b).toFixed(2)}`);
    check(t.accent, t.accentText, 4.5, 'botão');
    check(t.text, t.background, 7, 'texto');
    check(t.muted, t.background, 4.5, 'secundário');
    check(t.muted, t.surface, 4.5, 'secundário no cartão');
    check(t.heroText, t.heroFrom, 4.5, 'faixa 1');
    check(t.heroText, t.heroTo, 3, 'faixa 2');
  }
});

test('texto do lojista vale; texto gravado na criação da loja dá lugar ao do modelo', () => {
  assert.equal(storeCopy('pizzaria', { headline: 'Encontre o que você procura.' }).headline, 'Pizza boa é pizza quente.');
  assert.equal(storeCopy('pizzaria', { headline: 'Pizzaria da Ana' }).headline, 'Pizzaria da Ana');
  assert.equal(storeCopy('varejo-moderno', {}).headline, 'Encontre o que você procura.');
});

test('avisos e redes sociais', () => {
  assert.deepEqual(storeNotices({ announcement: ' A | B || ' }), ['A', 'B']);
  assert.equal(socialUrl('instagram', '@loja.teste'), 'https://www.instagram.com/loja.teste');
  assert.equal(socialUrl('facebook', 'https://m.facebook.com/loja/?x=1'), 'https://www.facebook.com/loja');
  assert.equal(socialUrl('instagram', 'javascript:alert(1)'), '');
  assert.equal(socialUrl('instagram', 'https://outro.site/loja'), '');
});

test('texto do banner sem imagem contrasta com qualquer fundo', () => {
  for (const bg of ['#4a0f1c', '#ffffff', '#16a34a', '#f5b301', '#808080', '#1d3557']) assert.ok(contrast(bg, textOn(bg)) >= 4.5, bg);
});
