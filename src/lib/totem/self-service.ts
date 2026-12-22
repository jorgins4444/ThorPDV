/** Autoatendimento: o que o gerenciador e o aparelho têm em comum. Sem tela e sem rede. */

/** Versão da tela do cliente. O totem informa a dele e o gerenciador compara com esta. */
export const KIOSK_VERSION = '2.2.0';

export const KIOSK_THEMES = [
  { code: 'verde', name: 'Verde Mercado', head: '#015921', button: '#078a10', soft: '#dcf5d2' },
  { code: 'azul', name: 'Moderno Azul', head: '#06265f', button: '#0a5cf5', soft: '#dbe9ff' },
  { code: 'laranja', name: 'Laranja Sabor', head: '#7a2a05', button: '#c2410c', soft: '#ffe8d6' },
  { code: 'roxo', name: 'Roxo Elegante', head: '#3b1772', button: '#6d28d9', soft: '#ece3ff' },
] as const;

export type CategoryKind = 'normal' | 'offers' | 'featured';
export type TotemCategory = { id: string; name: string; icon: string; color: string; kind: CategoryKind; image_id: string | null; active?: boolean; product_ids: string[]; product_count?: number };
type Item = { id: string; category: string | null };
export type Shelf<T extends Item> = { id: string; name: string; icon: string; color: string; image_id: string | null; products: T[] };

/** Sugestões para começar: nome, desenho e cor. */
export const CATEGORY_IDEAS: [string, string, string][] = [
  ['Hortifruti', '🍎', 'green'], ['Bebidas', '🥤', 'blue'], ['Frios', '🧀', 'amber'], ['Limpeza', '🧴', 'purple'],
  ['Alimentos', '🥖', 'amber'], ['Higiene Pessoal', '🧻', 'teal'], ['Carnes', '🥩', 'red'], ['Congelados', '🧊', 'blue'],
];
export const CATEGORY_ICONS = ['🍎', '🥬', '🥤', '💧', '🍺', '🍷', '🧀', '🥛', '🥩', '🍗', '🐟', '🥖', '🍞', '🍚', '🍝', '🍪', '🍫', '🍦', '🧊', '🍕', '🍔', '☕', '🧴', '🧽', '🧻', '🧼', '👶', '🐶', '💊', '👕', '🔧', '🎁', '🏷️', '⭐', '🛒'];

/**
 * Categorias que o cliente vê. Produto sem categoria vai para "Outros", para nada sumir do totem.
 * Enquanto a loja não cria nenhuma, valem os grupos do cadastro de produtos.
 */
export function buildShelves<T extends Item>(products: T[], categories: TotemCategory[], promotions: boolean): Shelf<T>[] {
  const byId = new Map(products.map(p => [p.id, p]));
  const shelf = (c: TotemCategory): Shelf<T> => ({ id: c.id, name: c.name, icon: c.icon, color: c.color, image_id: c.image_id, products: c.product_ids.flatMap(id => byId.get(id) ?? []) });
  const special = promotions ? categories.filter(c => c.kind !== 'normal').map(shelf) : [];
  const own = categories.filter(c => c.kind === 'normal').map(shelf);
  if (!own.some(s => s.products.length)) {
    const groups = new Map<string, T[]>();
    for (const p of products) { const name = p.category ?? 'Outros'; groups.set(name, [...(groups.get(name) ?? []), p]); }
    return [...special, ...[...groups].sort(([a], [b]) => a.localeCompare(b, 'pt-BR')).map(([name, list]) => ({ id: `grupo:${name}`, name, icon: '🛒', color: 'green', image_id: null, products: list }))].filter(s => s.products.length);
  }
  const placed = new Set(own.flatMap(s => s.products.map(p => p.id)));
  const rest = products.filter(p => !placed.has(p.id));
  return [...special, ...own, { id: 'outros', name: 'Outros', icon: '🛒', color: 'green', image_id: null, products: rest }].filter(s => s.products.length);
}

export const imagePath = (id: string, kiosk = false) => `/api/totem/foto?img=${id}${kiosk ? '&t=a' : ''}`;
