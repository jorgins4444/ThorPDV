/**
 * Temas visuais do Thor Gestão.
 * O tema escolhido fica no atributo `data-theme` do <html>; os estilos estão em src/app/themes.css.
 * Para incluir um tema: adicione-o aqui e crie o bloco `html[data-theme="<id>"]` no themes.css.
 */

export type ThemeId = 'azul' | 'classico' | 'executive' | 'moderno';

export type ThemeOption = {
  id: ThemeId;
  name: string;
  description: string;
  /** Cores da miniatura na tela de escolha: menu, fundo, destaque e cartão. */
  swatch: { sidebar: string; background: string; accent: string; card: string };
};

export const THEMES: ThemeOption[] = [
  {
    id: 'azul',
    name: 'Azul ERP',
    description: 'Menu azul-marinho, botões azuis, indicadores coloridos e tabelas com cabeçalho escuro.',
    swatch: { sidebar: 'linear-gradient(180deg,#04204f,#021333)', background: '#f1f6ff', accent: '#0b5cf5', card: '#ffffff' },
  },
  {
    id: 'classico',
    name: 'Clássico',
    description: 'Menu verde, conteúdo claro e destaques em roxo.',
    swatch: { sidebar: 'linear-gradient(180deg,#00a865,#009456)', background: '#f5f5f7', accent: '#8650dc', card: '#ffffff' },
  },
  {
    id: 'executive',
    name: 'Executive Studio',
    description: 'Menu verde-escuro, faixa de destaque no topo, cartões arredondados e botões em pílula.',
    swatch: { sidebar: 'linear-gradient(180deg,#0e6b43,#08482d)', background: 'linear-gradient(180deg,#f6f4fc,#eef2f7)', accent: '#16a34a', card: '#ffffff' },
  },
  {
    id: 'moderno',
    name: 'Painel Moderno',
    description: 'Menu azul-noite com detalhe verde, fundo suave e cartões com cores por indicador.',
    swatch: { sidebar: 'linear-gradient(180deg,#10223a,#0a1a2d)', background: 'linear-gradient(135deg,#f3f6fc,#f6f2fd)', accent: '#7c3aed', card: 'linear-gradient(135deg,#eafaf1,#ffffff)' },
  },
];

/** Usado enquanto a pessoa não escolhe um tema. */
export const DEFAULT_THEME: ThemeId = 'azul';
/** Visual das folhas de estilo sem `data-theme`. */
const BASE_THEME: ThemeId = 'classico';
export const THEME_STORAGE_KEY = 'thor:theme';

export function isThemeId(value: unknown): value is ThemeId {
  return THEMES.some(theme => theme.id === value);
}

/** Aplica o tema na página e o guarda neste navegador. */
export function applyTheme(id: ThemeId) {
  const root = document.documentElement;
  if (id === BASE_THEME) root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', id);
  try { localStorage.setItem(THEME_STORAGE_KEY, id); } catch {}
}

/** Script curto que roda antes da página aparecer, para não piscar o tema padrão. */
export const THEME_BOOT_SCRIPT = `(function(){var t='${DEFAULT_THEME}';try{var s=localStorage.getItem('${THEME_STORAGE_KEY}');if(s&&/^[a-z-]+$/.test(s))t=s;}catch(e){}if(t!=='${BASE_THEME}')document.documentElement.setAttribute('data-theme',t);})();`;
