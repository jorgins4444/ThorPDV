import type { ReactElement } from 'react';

export type ErpIconName = 'home' | 'cart' | 'package' | 'warehouse' | 'truck' | 'cash' | 'receipt' | 'users' | 'chart' | 'settings' | 'search' | 'store' | 'chevronLeft' | 'chevronRight';

const paths: Record<ErpIconName, ReactElement> = {
  home: <><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/><path d="M10 20v-6h4v6"/></>,
  cart: <><circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2.5 3.5h3l2.4 11.2a1.5 1.5 0 0 0 1.5 1.2h8.4a1.5 1.5 0 0 0 1.5-1.1L21 7.5H6.4"/></>,
  package: <><path d="M12 2.8 20.5 7.4v9.2L12 21.2l-8.5-4.6V7.4z"/><path d="M3.5 7.4 12 12l8.5-4.6"/><path d="M12 12v9.2"/><path d="m7.8 5.1 8.4 4.6"/></>,
  warehouse: <><path d="M2.5 9 12 4l9.5 5v11.5h-19z"/><path d="M6.5 20.5V12h11v8.5"/><path d="M6.5 15.5h11"/></>,
  truck: <><path d="M2.5 5.5h11v10h-11z"/><path d="M13.5 9h4.2l3.3 3.6v2.9h-7.5"/><circle cx="6.5" cy="18" r="1.8"/><circle cx="17" cy="18" r="1.8"/></>,
  cash: <><rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/><path d="M6 9.5v5M18 9.5v5"/></>,
  receipt: <><path d="M5.5 2.8h13v18.4l-2.2-1.4-2.1 1.4-2.2-1.4-2.2 1.4-2.1-1.4-2.2 1.4z"/><path d="M9 8h6M9 11.5h6M9 15h3.5"/></>,
  users: <><circle cx="9" cy="8" r="3.3"/><path d="M2.8 20c.5-3.6 3-5.6 6.2-5.6s5.7 2 6.2 5.6"/><path d="M15.5 4.9a3.2 3.2 0 0 1 0 6.2"/><path d="M17.8 14.6c1.9.6 3.1 2.4 3.4 5.4"/></>,
  chart: <><path d="M3.5 3.5v17h17"/><path d="M8 16v-4.5M12.5 16V7.5M17 16v-6.5"/></>,
  settings: <><circle cx="12" cy="12" r="3"/><path d="M19.4 13.5a7.6 7.6 0 0 0 0-3l2-1.6-2-3.4-2.4.9a7.6 7.6 0 0 0-2.6-1.5L14 2.4h-4l-.4 2.5A7.6 7.6 0 0 0 7 6.4l-2.4-.9-2 3.4 2 1.6a7.6 7.6 0 0 0 0 3l-2 1.6 2 3.4 2.4-.9a7.6 7.6 0 0 0 2.6 1.5l.4 2.5h4l.4-2.5a7.6 7.6 0 0 0 2.6-1.5l2.4.9 2-3.4z"/></>,
  store: <><path d="M4 9.5 5.5 4h13L20 9.5"/><path d="M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0"/><path d="M5.5 12v8h13v-8"/><path d="M10 20v-4.5h4V20"/></>,
  search: <><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></>,
  chevronLeft: <path d="m15 6-6 6 6 6"/>,
  chevronRight: <path d="m9 6 6 6-6 6"/>,
};

export function ErpIcon({ name, size = 16 }: { name: ErpIconName; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{paths[name]}</svg>;
}
