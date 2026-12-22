import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildShelves } from '../src/lib/totem/self-service.ts';

const products = [['a', 'Mercearia'], ['b', 'Bebidas'], ['c', null]].map(([id, category]) => ({ id, category }));
const cat = (id, product_ids, kind = 'normal') => ({ id, name: id, icon: '🛒', color: 'green', kind, image_id: null, product_ids });
const view = shelves => shelves.map(s => `${s.name}:${s.products.map(p => p.id).join('')}`);

test('produto sem categoria vai para Outros e não some do totem', () => {
  assert.deepEqual(view(buildShelves(products, [cat('Frios', ['b'])], true)), ['Frios:b', 'Outros:ac']);
});
test('sem categoria criada valem os grupos do cadastro', () => {
  assert.deepEqual(view(buildShelves(products, [], true)), ['Bebidas:b', 'Mercearia:a', 'Outros:c']);
  assert.deepEqual(view(buildShelves(products, [cat('Frios', ['fora'])], true)), ['Bebidas:b', 'Mercearia:a', 'Outros:c']);
});
test('ofertas aparecem só com promoções ligadas e não tiram o produto da categoria', () => {
  const list = [cat('Ofertas', ['a'], 'offers'), cat('Tudo', ['a', 'b', 'c'])];
  assert.deepEqual(view(buildShelves(products, list, true)), ['Ofertas:a', 'Tudo:abc']);
  assert.deepEqual(view(buildShelves(products, list, false)), ['Tudo:abc']);
});
