import type { ReactNode } from 'react';

/** Ícones de traço do ThorControl (24×24, currentColor). */
const P: Record<string, ReactNode> = {
  home: <><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V21h14V9.5" /><path d="M10 21v-6h4v6" /></>,
  chart: <><path d="M4 20V10" /><path d="M10 20V4" /><path d="M16 20v-7" /><path d="M21 20H3" /></>,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5" /><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8" /><path d="M18 14.8c2 .7 3.2 2.4 3.5 5.2" /></>,
  file: <><path d="M14 3H6v18h12V7z" /><path d="M14 3v4h4" /><path d="M9 12h6M9 16h6" /></>,
  refresh: <><path d="M20 11a8 8 0 0 0-14.6-4.5L4 8" /><path d="M4 3v5h5" /><path d="M4 13a8 8 0 0 0 14.6 4.5L20 16" /><path d="M20 21v-5h-5" /></>,
  globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18" /><path d="M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z" /></>,
  building: <><rect x="5" y="3" width="14" height="18" rx="1" /><path d="M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2" /><path d="M10 21v-3h4v3" /></>,
  tag: <><path d="M3 12V4h8l10 10-8 8z" /><circle cx="7.5" cy="8.5" r="1.4" /></>,
  headset: <><path d="M4 14v-2a8 8 0 0 1 16 0v2" /><rect x="3" y="14" width="4" height="6" rx="1.5" /><rect x="17" y="14" width="4" height="6" rx="1.5" /><path d="M19 20c0 1-1.5 1.5-4 1.5" /></>,
  bank: <><path d="M3 9 12 4l9 5" /><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8" /><path d="M3 21h18" /></>,
  bell: <><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z" /><path d="M10 21h4" /></>,
  shield: <><path d="M12 3 4.5 6v6c0 4.4 3.1 7.8 7.5 9 4.4-1.2 7.5-4.6 7.5-9V6z" /><path d="m9 12 2 2 4-4" /></>,
  cube: <><path d="M12 3 4 7.5v9L12 21l8-4.5v-9z" /><path d="M4 7.5 12 12l8-4.5M12 12v9" /></>,
  puzzle: <><path d="M5 8h3.5a2 2 0 1 1 4 0H16v3.5a2 2 0 1 1 0 4V19H5z" /></>,
  bars: <><path d="M5 20v-6M10 20V9M15 20v-9M20 20V5" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5v.5" /></>,
  bolt: <path d="M13 2 4 14h7l-1 8 9-12h-7z" />,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.4-4.4" /></>,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3.5 6.5 8.5 6.5 8.5-6.5" /></>,
  phone: <path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z" />,
  calendar: <><rect x="3.5" y="5" width="17" height="15.5" rx="2" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>,
  monitor: <><rect x="3" y="4" width="18" height="12" rx="1.5" /><path d="M8 20h8M12 16v4" /></>,
  store: <><path d="M4 9 5.5 4h13L20 9" /><path d="M4 9a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0A2.7 2.7 0 0 0 20 9" /><path d="M5 11v9h14v-9" /><path d="M10 20v-5h4v5" /></>,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  save: <><path d="M5 3h11l3 3v15H5z" /><path d="M8 3v5h7V3M8 21v-7h8v7" /></>,
  logout: <><path d="M10 4H5v16h5" /><path d="M15 8l4 4-4 4M19 12H9" /></>,
  eraser: <><path d="M20 20H9" /><path d="m4 15 9-10 7 6.5-8 8.5H8z" /></>,
  crown: <path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z" />,
  cart: <><circle cx="9" cy="20" r="1.4" /><circle cx="18" cy="20" r="1.4" /><path d="M2.5 3.5h3l2.4 11.5h11l2-8H6.6" /></>,
  box: <><path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z" /><path d="M3 7.5l9 4.5 9-4.5M7.5 5.3l9 4.5" /></>,
  truck: <><path d="M3 6h11v10H3zM14 9h4l3 3.5V16h-7" /><circle cx="7" cy="18" r="1.8" /><circle cx="17.5" cy="18" r="1.8" /></>,
  wallet: <><rect x="3" y="6" width="18" height="14" rx="2" /><path d="M3 10h18M16 14.5h2" /><path d="M6 6l9-3 1.5 3" /></>,
  flame: <path d="M12 3c1 4 5 5.5 5 10a5 5 0 0 1-10 0c0-2.5 1.5-3.5 2-6 1.5 1 2 2.5 2 2.5S13 6 12 3z" />,
  plug: <><path d="M9 3v5M15 3v5" /><path d="M6 8h12v3a6 6 0 0 1-12 0z" /><path d="M12 17v4" /></>,
  sparkle: <path d="M12 3c.8 4.2 2.8 6.2 7 7-4.2.8-6.2 2.8-7 7-.8-4.2-2.8-6.2-7-7 4.2-.8 6.2-2.8 7-7z" />,
  chevron: <path d="m6 9 6 6 6-6" />,
  plus: <path d="M12 5v14M5 12h14" />,
  key: <><circle cx="8" cy="15" r="4" /><path d="m11 12 9-9M17 6l3 3M14.5 8.5l2 2" /></>,
};

export function Icon({ name, size = 20, className }: { name: string; size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {P[name] ?? P.cube}
    </svg>
  );
}

/** Ícone e cor de cada nicho, para os cartões de Segmento / Nicho. */
export const NICHE_LOOK: Record<string, { emoji: string; tone: string }> = {
  automotivo: { emoji: '🚗', tone: '#2563eb' },
  construcao: { emoji: '🏠', tone: '#ea580c' },
  agronegocio: { emoji: '🚜', tone: '#16a34a' },
  beleza: { emoji: '🌸', tone: '#db2777' },
  saude: { emoji: '❤️', tone: '#dc2626' },
  moda: { emoji: '👕', tone: '#2563eb' },
  moveis: { emoji: '🛋️', tone: '#7c3aed' },
  tecnologia: { emoji: '💻', tone: '#0891b2' },
  turismo: { emoji: '🏨', tone: '#2563eb' },
  servicos: { emoji: '⚙️', tone: '#475569' },
  mercados: { emoji: '🛒', tone: '#16a34a' },
  alimentacao: { emoji: '🍴', tone: '#ea580c' },
  pet: { emoji: '🐾', tone: '#a16207' },
  educacao: { emoji: '🎓', tone: '#4f46e5' },
  imobiliario: { emoji: '🏢', tone: '#0f766e' },
  transporte: { emoji: '🚚', tone: '#b45309' },
  distribuicao: { emoji: '📦', tone: '#9333ea' },
  papelaria: { emoji: '✏️', tone: '#ca8a04' },
  eventos: { emoji: '🎉', tone: '#db2777' },
  esportes: { emoji: '🏋️', tone: '#16a34a' },
  financeiro: { emoji: '💰', tone: '#15803d' },
  comunicacao: { emoji: '📣', tone: '#e11d48' },
  joalheria: { emoji: '💎', tone: '#0284c7' },
  'servicos-profissionais': { emoji: '💼', tone: '#334155' },
};

export const MODULE_ICON: Record<string, string> = {
  people: 'users', sales: 'cart', products: 'cube', pricing: 'tag', stock: 'box', purchases: 'truck', finance: 'wallet',
  fiscal: 'file', production: 'flame', reports: 'bars', administration: 'building', branches: 'store', integrations: 'plug',
  support: 'headset', pdv: 'monitor', digital_retail: 'globe', self_service: 'monitor',
};
