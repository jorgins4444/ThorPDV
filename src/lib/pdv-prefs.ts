/**
 * Preferências do PDV web (Nova Venda): atalhos das formas de pagamento,
 * visualização dos produtos e aparência de cada parte da tela.
 * Ficam no navegador: valem para o computador em que foram definidas.
 */

export const PDV_PREFS_KEY = 'thor:sale:prefs:v1';

export const PDV_PARTS = [
  { id: 'top', label: 'Botões do topo' },
  { id: 'find', label: 'Busca, tabela e cliente' },
  { id: 'products', label: 'Produtos' },
  { id: 'cart', label: 'Itens e total da venda' },
  { id: 'bottom', label: 'Indicadores e Finalizar Venda' },
  { id: 'checkout', label: 'Janela de pagamento' },
] as const;
export type PdvPart = (typeof PDV_PARTS)[number]['id'];

export const PDV_SIZES = [
  { value: 85, label: 'Pequeno' },
  { value: 100, label: 'Normal' },
  { value: 115, label: 'Grande' },
  { value: 130, label: 'Muito grande' },
] as const;

export const PDV_FONTS = [
  { id: 'arial', label: 'Arial (padrão)', stack: 'Arial, Helvetica, sans-serif' },
  { id: 'segoe', label: 'Segoe UI', stack: '"Segoe UI", system-ui, sans-serif' },
  { id: 'verdana', label: 'Verdana', stack: 'Verdana, Geneva, sans-serif' },
  { id: 'trebuchet', label: 'Trebuchet', stack: '"Trebuchet MS", Tahoma, sans-serif' },
  { id: 'georgia', label: 'Georgia', stack: 'Georgia, "Times New Roman", serif' },
  { id: 'mono', label: 'Courier (cupom)', stack: '"Courier New", Courier, monospace' },
] as const;
export type PdvFont = (typeof PDV_FONTS)[number]['id'];

export type PartLook = { size: number; font: PdvFont };
export type PdvPrefs = {
  view: 'grid' | 'list';
  /** código da forma de pagamento -> tecla, ex.: { pix: 'F4', cash: 'Alt+1' } */
  shortcuts: Record<string, string>;
  look: Record<PdvPart, PartLook>;
};

export const defaultLook = () => Object.fromEntries(PDV_PARTS.map(p => [p.id, { size: 100, font: 'arial' }])) as Record<PdvPart, PartLook>;
export const defaultPrefs = (): PdvPrefs => ({ view: 'grid', shortcuts: {}, look: defaultLook() });

/** Teclas que a tela ou o navegador já usam. */
const RESERVED: Record<string, string> = {
  F5: 'F5 atualiza a página.',
  F10: 'F10 já é usada em Finalizar Venda.',
  F11: 'F11 abre a tela cheia do navegador.',
  F12: 'F12 abre as ferramentas do navegador.',
};
const VALID = /^(F([1-9]|1[0-2])|Alt\+[A-Z0-9])$/;
export const shortcutAllowed = (key: string) => VALID.test(key) && !RESERVED[key];

type KeyInfo = { key: string; code: string; altKey: boolean; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean };

/** Nome da tecla ("F2", "Alt+1") ou '' quando não serve de atalho. */
export function shortcutFromEvent(e: KeyInfo): string {
  if (e.ctrlKey || e.metaKey || e.shiftKey) return '';
  if (/^F([1-9]|1[0-2])$/.test(e.key)) return e.altKey ? '' : e.key;
  if (!e.altKey) return '';
  const match = /^(?:Key([A-Z])|Digit([0-9])|Numpad([0-9]))$/.exec(e.code);
  return match ? `Alt+${match[1] ?? match[2] ?? match[3]}` : '';
}

/** Motivo para recusar a tecla, ou '' se ela pode ser usada em `method`. */
export function shortcutProblem(key: string, method: string, shortcuts: Record<string, string>, nameOf: (code: string) => string): string {
  if (!key) return 'Use F1 a F9 ou Alt com uma letra ou número.';
  if (RESERVED[key]) return `${RESERVED[key]} Escolha outra.`;
  if (!shortcutAllowed(key)) return 'Use F1 a F9 ou Alt com uma letra ou número.';
  const owner = Object.keys(shortcuts).find(code => code !== method && shortcuts[code] === key);
  return owner ? `${key} já está em ${nameOf(owner)}.` : '';
}

/** Alt+1, Alt+2... na ordem das formas de pagamento. */
export const suggestedShortcuts = (codes: string[]) => Object.fromEntries(codes.slice(0, 9).map((code, i) => [code, `Alt+${i + 1}`]));

/** Lê o que está gravado, descartando o que for inválido ou repetido. */
export function parsePrefs(raw: string | null): PdvPrefs {
  const prefs = defaultPrefs();
  let saved: unknown;
  try { saved = JSON.parse(raw || 'null'); } catch { return prefs; }
  if (!saved || typeof saved !== 'object') return prefs;
  const { view, shortcuts, look } = saved as Record<string, unknown>;
  if (view === 'list') prefs.view = 'list';
  if (shortcuts && typeof shortcuts === 'object') {
    const used = new Set<string>();
    for (const [code, key] of Object.entries(shortcuts)) {
      if (typeof key !== 'string' || !shortcutAllowed(key) || used.has(key)) continue;
      used.add(key);
      prefs.shortcuts[code] = key;
    }
  }
  if (look && typeof look === 'object') {
    for (const { id } of PDV_PARTS) {
      const part = (look as Record<string, Partial<PartLook> | undefined>)[id];
      if (PDV_SIZES.some(s => s.value === part?.size)) prefs.look[id].size = Number(part?.size);
      if (PDV_FONTS.some(f => f.id === part?.font)) prefs.look[id].font = part?.font as PdvFont;
    }
  }
  return prefs;
}
