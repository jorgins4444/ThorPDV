/** Ícones da tela Nova Venda (traço, 24×24, herdam a cor do texto). */

type IconProps = { size?: number; className?: string };

function Svg({ size = 20, className, children }: IconProps & { children: React.ReactNode }) {
  return <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;
}

export const SaleIcon = {
  store: (p: IconProps) => <Svg {...p}><path d="M3 9l1.5-5h15L21 9" /><path d="M4 9v11h16V9" /><path d="M3 9a3 3 0 006 0 3 3 0 006 0 3 3 0 006 0" /><path d="M10 20v-5h4v5" /></Svg>,
  search: (p: IconProps) => <Svg {...p}><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></Svg>,
  barcode: (p: IconProps) => <Svg {...p}><path d="M4 6v12M7 6v12M10 6v12M14 6v12M17 6v12M20 6v12" /><path d="M2 4h2M20 4h2M2 20h2M20 20h2" /></Svg>,
  grid: (p: IconProps) => <Svg {...p}><rect x="3" y="3" width="5" height="5" rx="1" /><rect x="10" y="3" width="5" height="5" rx="1" /><rect x="17" y="3" width="4" height="5" rx="1" /><rect x="3" y="10" width="5" height="5" rx="1" /><rect x="10" y="10" width="5" height="5" rx="1" /><rect x="17" y="10" width="4" height="5" rx="1" /><rect x="3" y="17" width="5" height="4" rx="1" /><rect x="10" y="17" width="5" height="4" rx="1" /><rect x="17" y="17" width="4" height="4" rx="1" /></Svg>,
  user: (p: IconProps) => <Svg {...p}><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0116 0" /></Svg>,
  chevronDown: (p: IconProps) => <Svg {...p}><path d="M6 9l6 6 6-6" /></Svg>,
  chevronRight: (p: IconProps) => <Svg {...p}><path d="M9 6l6 6-6 6" /></Svg>,
  box: (p: IconProps) => <Svg {...p}><path d="M21 8l-9-5-9 5 9 5 9-5z" /><path d="M3 8v8l9 5 9-5V8" /><path d="M12 13v8" /></Svg>,
  cart: (p: IconProps) => <Svg {...p}><circle cx="9" cy="20" r="1.5" /><circle cx="18" cy="20" r="1.5" /><path d="M2 3h3l2.6 12.2a2 2 0 002 1.6h8.6a2 2 0 002-1.5L22 7H6" /></Svg>,
  cartPlus: (p: IconProps) => <Svg {...p}><circle cx="9" cy="20" r="1.5" /><circle cx="18" cy="20" r="1.5" /><path d="M2 3h3l2.6 12.2a2 2 0 002 1.6h8.6a2 2 0 002-1.5L22 7H6" /><path d="M14 9v4M12 11h4" /></Svg>,
  trash: (p: IconProps) => <Svg {...p}><path d="M4 7h16" /><path d="M9 7V4h6v3" /><path d="M6 7l1 13h10l1-13" /><path d="M10 11v6M14 11v6" /></Svg>,
  minus: (p: IconProps) => <Svg {...p}><path d="M5 12h14" /></Svg>,
  plus: (p: IconProps) => <Svg {...p}><path d="M12 5v14M5 12h14" /></Svg>,
  percent: (p: IconProps) => <Svg {...p}><path d="M19 5L5 19" /><circle cx="7" cy="7" r="2.5" /><circle cx="17" cy="17" r="2.5" /></Svg>,
  pencil: (p: IconProps) => <Svg {...p}><path d="M4 20h4L19 9l-4-4L4 16v4z" /><path d="M13.5 6.5l4 4" /></Svg>,
  calculator: (p: IconProps) => <Svg {...p}><rect x="5" y="2" width="14" height="20" rx="2" /><path d="M8 6h8" /><path d="M8 11h.01M12 11h.01M16 11h.01M8 15h.01M12 15h.01M16 15h.01M8 18h.01M12 18h.01M16 18h.01" /></Svg>,
  card: (p: IconProps) => <Svg {...p}><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20" /><path d="M6 15h4" /></Svg>,
  check: (p: IconProps) => <Svg {...p}><path d="M5 12l4.5 4.5L19 7" /></Svg>,
  checkCircle: (p: IconProps) => <Svg {...p}><circle cx="12" cy="12" r="10" /><path d="M7.5 12l3 3 6-6" /></Svg>,
  document: (p: IconProps) => <Svg {...p}><path d="M6 2h9l5 5v15H6z" /><path d="M14 2v6h6" /><path d="M9 13h6M9 17h6" /></Svg>,
  minusCircle: (p: IconProps) => <Svg {...p}><circle cx="12" cy="12" r="10" /><path d="M8 12h8" /></Svg>,
  plusCircle: (p: IconProps) => <Svg {...p}><circle cx="12" cy="12" r="10" /><path d="M12 8v8M8 12h8" /></Svg>,
  trendUp: (p: IconProps) => <Svg {...p}><path d="M3 20h18" /><path d="M5 16l4-5 3 3 6-7" /><path d="M14 7h4v4" /></Svg>,
  bag: (p: IconProps) => <Svg {...p}><path d="M5 8h14l-1 13H6z" /><path d="M9 8V6a3 3 0 016 0v2" /></Svg>,
  list: (p: IconProps) => <Svg {...p}><path d="M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01" /></Svg>,
  gear: (p: IconProps) => <Svg {...p}><circle cx="12" cy="12" r="3.2" /><path d="M19.4 15a1.7 1.7 0 00.34 1.87l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.7 1.7 0 00-2.88 1.2V21a2 2 0 11-4 0v-.09a1.7 1.7 0 00-2.91-1.2l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.7 1.7 0 00-1.2-2.88H3a2 2 0 110-4h.09a1.7 1.7 0 001.2-2.91l-.06-.06a2 2 0 112.83-2.83l.06.06a1.7 1.7 0 002.88-1.2V3a2 2 0 114 0v.09a1.7 1.7 0 002.88 1.2l.06-.06a2 2 0 112.83 2.83l-.06.06a1.7 1.7 0 001.2 2.88H21a2 2 0 110 4h-.09a1.7 1.7 0 00-1.51 1z" /></Svg>,
  clock: (p: IconProps) => <Svg {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></Svg>,
};

/** Ícone colorido de cada forma de pagamento, como na tela de referência. */
export function PaymentGlyph({ code }: { code: string }) {
  if (code === 'cash') return <svg width="30" height="24" viewBox="0 0 30 24" aria-hidden="true"><rect x="1" y="4" width="28" height="16" rx="3" fill="#22a45d" /><rect x="4" y="7" width="22" height="10" rx="2" fill="none" stroke="#bff0d2" strokeWidth="1.4" /><circle cx="15" cy="12" r="3.4" fill="#bff0d2" /><text x="15" y="14.2" textAnchor="middle" fontSize="5.5" fontWeight="900" fill="#15803d">$</text></svg>;
  if (code === 'pix') return <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true"><g fill="#32bcad"><path d="M13 2l5 5-5 5-5-5z" /><path d="M13 14l5 5-5 5-5-5z" /><path d="M2 13l5-5 5 5-5 5z" /><path d="M14 13l5-5 5 5-5 5z" /></g></svg>;
  if (code === 'debit_card') return <svg width="30" height="22" viewBox="0 0 30 22" aria-hidden="true"><rect x="1" y="1" width="28" height="20" rx="3" fill="#6d5ce8" /><rect x="1" y="6" width="28" height="4" fill="#3f2fb8" /><rect x="5" y="14" width="9" height="3" rx="1" fill="#c9c2ff" /></svg>;
  if (code === 'credit_card') return <svg width="30" height="22" viewBox="0 0 30 22" aria-hidden="true"><rect x="1" y="1" width="28" height="20" rx="3" fill="#2f86eb" /><rect x="1" y="6" width="28" height="4" fill="#1b5fb5" /><rect x="5" y="14" width="9" height="3" rx="1" fill="#bfe0ff" /><circle cx="22" cy="15.5" r="2.4" fill="#ffd24d" /></svg>;
  if (code === 'voucher') return <svg width="30" height="24" viewBox="0 0 30 24" aria-hidden="true"><path d="M3 5h24v4a3 3 0 000 6v4H3v-4a3 3 0 000-6z" fill="#f5a524" /><path d="M11 5v14" stroke="#ffe3a3" strokeWidth="1.6" strokeDasharray="2 2" /></svg>;
  if (code === 'crediario' || code === 'boleto') return <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true"><rect x="3" y="5" width="20" height="18" rx="3" fill="#0f8a3f" /><rect x="3" y="5" width="20" height="6" rx="3" fill="#0a6b30" /><path d="M8 2.5v5M18 2.5v5" stroke="#0a6b30" strokeWidth="2" strokeLinecap="round" /><path d="M9 16.5l3 3 5.5-5.5" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
  if (code === 'store_credit') return <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true"><path d="M13 2l3.3 6.9 7.5 1-5.5 5.2 1.4 7.5L13 19l-6.7 3.6 1.4-7.5L2.2 9.9l7.5-1z" fill="#7c4ddf" /></svg>;
  if (code === 'store_credit_voucher') return <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true"><rect x="3" y="10" width="20" height="13" rx="2" fill="#8b5cf6" /><rect x="2" y="7" width="22" height="5" rx="1.5" fill="#a78bfa" /><path d="M13 7v16" stroke="#ede9fe" strokeWidth="2" /><path d="M13 7c-2-4-6-4-6-1.5S10 7 13 7c3 0 6-1 6-1.5S15 3 13 7z" fill="#c4b5fd" /></svg>;
  return <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true"><g fill="#6d4fe0"><circle cx="5" cy="13" r="3" /><circle cx="13" cy="13" r="3" /><circle cx="21" cy="13" r="3" /></g></svg>;
}
