/** Desenhos do gerenciador do totem. */
const P: Record<string, React.ReactNode> = {
  home: <path d="M12 2.5 1.5 12H4v9h6v-6h4v6h6v-9h2.5L19 8.7V4h-3v2Z" />,
  kiosk: <path fillRule="evenodd" d="M6 1h12a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2h-3l1 3h2v2H6v-2h2l1-3H6a2 2 0 0 1-2-2V3a2 2 0 0 1 2-2Zm1 3v9h10V4Zm3 10.5h4V16h-4Z" />,
  box: <path d="M12 1 2 5.8l10 4.7 10-4.7ZM1.5 7.6v10.6l9.5 4.6V12.1Zm21 0L13 12.1v10.7l9.5-4.6Z" />,
  list: <path d="M1 3h5v4H1Zm7 0h15v4H8ZM1 10h5v4H1Zm7 0h15v4H8ZM1 17h5v4H1Zm7 0h15v4H8Z" />,
  pay: <path d="M3 4h18a2 2 0 0 1 2 2v2H1V6a2 2 0 0 1 2-2ZM1 11h22v7a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2Zm3 4v2h6v-2Z" />,
  till: <path fillRule="evenodd" d="M7 1h10v4h-4v2h6l3 9v5a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-5l3-9h6V5H7Zm0 9-1.300 5h12.600L17 10Zm2 8v2h6v-2Z" />,
  gear: <path fillRule="evenodd" d="m10 1-.6 3-2 .8L4.9 3.2 2.2 5.9l1.6 2.5-.8 2L0 11v3l3 .6.8 2-1.6 2.5 2.7 2.7 2.5-1.6 2 .8.6 3h4l.6-3 2-.8 2.5 1.6 2.7-2.7-1.6-2.5.8-2 3-.6v-3l-3-.6-.8-2 1.6-2.5-2.7-2.7-2.5 1.6-2-.8L14 1Zm2 7.5a4 4 0 1 1 0 8 4 4 0 0 1 0-8Z" />,
  chart: <path d="M1 9h4v13H1Zm6-6h4v19H7Zm6 9h4v10h-4Zm6-5h4v15h-4Z" />,
  power: <path fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" d="M12 2v10M6.500 5.500a8.500 8.500 0 1 0 11 0" />,
  sync: <path fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" d="M20 11a8 8 0 0 0-14.500-3.500L4 9.500M4 4v5.500h5.500M4 13a8 8 0 0 0 14.500 3.500l1.500-2M20 20v-5.500h-5.500" />,
  lock: <path fillRule="evenodd" d="M12 1a6 6 0 0 0-6 6v3H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2h-1V7a6 6 0 0 0-6-6Zm3.200 9H8.800V7a3.200 3.200 0 0 1 6.400 0ZM12 13.500a2 2 0 0 1 1 3.700V20h-2v-2.800a2 2 0 0 1 1-3.700Z" />,
  pencil: <path d="m16 2 6 6-2.500 2.500-6-6ZM12 6l6 6L8 22H2v-6Z" />,
  copy: <path fill="none" stroke="currentColor" strokeWidth="2.200" strokeLinejoin="round" d="M8 2h9l4 4v11H8ZM8 7H3v15h12v-5" />,
  check: <><circle cx="12" cy="12" r="11" /><path fill="none" stroke="#fff" strokeWidth="2.800" strokeLinecap="round" strokeLinejoin="round" d="m7 12.500 3.500 3.500L17 9" /></>,
  wifi: <path fill="none" stroke="currentColor" strokeWidth="2.600" strokeLinecap="round" d="M2 9a14.500 14.500 0 0 1 20 0M5.500 13a9.500 9.500 0 0 1 13 0M9 16.800a4.500 4.500 0 0 1 6 0M12 20.200v.1" />,
  palette: <path fillRule="evenodd" d="M12 1a11 11 0 0 0 0 22c2 0 2.600-1.400 2-3-.8-2 .5-3.500 2.500-3.500H19a4 4 0 0 0 4-4C23 5.500 18 1 12 1ZM5.500 10a1.800 1.800 0 1 1 0 3.600 1.800 1.800 0 0 1 0-3.600ZM8.500 5a1.800 1.800 0 1 1 0 3.600 1.800 1.800 0 0 1 0-3.600Zm6 0a1.800 1.800 0 1 1 0 3.600 1.800 1.800 0 0 1 0-3.600Zm4 4.500a1.800 1.800 0 1 1 0 3.600 1.800 1.800 0 0 1 0-3.600Z" />,
  brush: <path d="M21 1c1.500 0 2.200 1.500 1.300 2.800L14 14.500 10.500 11 19.500 2ZM9 12.500l3.500 3.500c.5 4-3.500 7-11 6 2-1 2.200-2.500 2.500-5s2.500-4.700 5-4.500Z" />,
  save: <path fillRule="evenodd" d="M3 2h14l5 5v13a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V3a1 1 0 0 1 1-1Zm4 2v5h9V4Zm-1 9v7h12v-7Z" />,
  shield: <path fillRule="evenodd" d="M12 1 2 4.500V11c0 6 4 10 10 12 6-2 10-6 10-12V4.500ZM7 8h10v5l-5 4-5-4Z" />,
  eye: <path fillRule="evenodd" d="M12 4C6 4 2 9 1 12c1 3 5 8 11 8s10-5 11-8c-1-3-5-8-11-8Zm0 2.500c4 0 7 3 8.300 5.500-1.300 2.500-4.300 5.500-8.300 5.500S5 14.500 3.700 12C5 9.500 8 6.500 12 6.500Zm0 2a3.500 3.500 0 1 1 0 7 3.500 3.500 0 0 1 0-7Z" />,
  link: <path fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" d="M14 4h6v6M20 4l-9 9M10 5H4v15h15v-6" />,
  plus: <path fill="none" stroke="currentColor" strokeWidth="2.800" strokeLinecap="round" d="M12 3v18M3 12h18" />,
  next: <path fill="none" stroke="currentColor" strokeWidth="2.800" strokeLinecap="round" strokeLinejoin="round" d="m8 3 9 9-9 9" />,
  up: <path fill="none" stroke="currentColor" strokeWidth="2.800" strokeLinecap="round" strokeLinejoin="round" d="m4 16 8-8 8 8" />,
  down: <path fill="none" stroke="currentColor" strokeWidth="2.800" strokeLinecap="round" strokeLinejoin="round" d="m4 8 8 8 8-8" />,
  info: <><circle cx="12" cy="12" r="11" /><path d="M10.500 10h3v8h-3Zm0-4.500h3v3h-3Z" fill="#fff" /></>,
  cart: <path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="M1.500 3H5l3 13h11.500l2.500-9H6m3 4h12M10 7l1 9m4-9v9m4-9-1 9M10 20.500v.1m8-.1v.1" />,
  tag: <path fillRule="evenodd" d="M2 2h9v9H2Zm3 3v3h3V5Zm8-3h9v9h-9Zm3 3v3h3V5ZM2 13h9v9H2Zm3 3v3h3v-3Zm8-3h3v3h-3Zm6 0h3v3h-3Zm-3 3h3v3h-3Zm-3 3h3v3h-3Zm6 0h3v3h-3Z" />,
};
export function Mark({ name, size = 22 }: { name: keyof typeof P | string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">{P[name]}</svg>;
}
