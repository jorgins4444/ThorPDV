/** Desenhos da tela do autoatendimento. Em SVG: abrem sem internet e não perdem nitidez no totem. */

const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
const flip = (s: string) => s.replace(/[01]/g, b => (b === '0' ? '1' : '0'));
/** Barras de um EAN-13, para o desenho ser um código de verdade. */
function ean13(code: string) {
  const d = [...code].map(Number);
  const left = d.slice(1, 7).map((n, i) => PARITY[d[0]][i] === 'L' ? L[n] : [...flip(L[n])].reverse().join('')).join('');
  return `101${left}01010${d.slice(7).map(n => flip(L[n])).join('')}101`;
}
const BARS = ean13('7896123456789');

export function Logo() {
  return <svg viewBox="0 0 56 84" aria-hidden="true"><path d="M3 8C2 4 5 2 9 2h11c4 0 6 2 6 6v19c0 3 1 4 4 4h11c5 0 6 3 4 7L36 60c-1 3 0 5 3 5h9c4 0 5 3 4 6l-2 6c-1 3-3 4-6 4H28c-6 0-8-4-6-9l8-21c1-3 0-5-3-5H15c-4 0-6-2-6-6V25C9 20 4 14 3 8Z" fill="#ffd400" /></svg>;
}

export function ScannerArt() {
  return <svg viewBox="100 0 900 290" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
    <defs>
      <linearGradient id="k-body" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#5a5a5c" /><stop offset=".35" stopColor="#2d2d2f" /><stop offset="1" stopColor="#0f0f10" /></linearGradient>
      <linearGradient id="k-grip" x1="0" y1="0" x2="1" y2=".35"><stop offset="0" stopColor="#1a1a1b" /><stop offset=".4" stopColor="#4a4a4c" /><stop offset="1" stopColor="#121213" /></linearGradient>
      <linearGradient id="k-beam" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#ff2b2b" stopOpacity=".85" /><stop offset=".6" stopColor="#ff4a4a" stopOpacity=".6" /><stop offset="1" stopColor="#ff6a6a" stopOpacity="0" /></linearGradient>
      <linearGradient id="k-paper" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" /><stop offset="1" stopColor="#ececee" /></linearGradient>
      <filter id="k-shadow" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="4" dy="8" stdDeviation="8" floodOpacity=".28" /></filter>
    </defs>
    <g transform="rotate(-3.5 722 128)" filter="url(#k-shadow)">
      <rect x="556" y="38" width="334" height="186" rx="26" fill="url(#k-paper)" />
      <g fill="#141414">
        {[...BARS].map((b, i) => b === '1' && <rect key={i} x={605 + i * 2.5} y="62" width="2.7" height={i < 3 || i > 91 || (i > 44 && i < 50) ? 122 : 96} />)}
        <g fontFamily="'Segoe UI', 'Noto Sans', Arial, sans-serif" fontSize="34"><text x="582" y="194">7</text><text x="613" y="194" textLength="100">896123</text><text x="730" y="194" textLength="100">456789</text></g>
      </g>
    </g>
    <path d="M458 64 712 88 712 176 446 134Z" fill="url(#k-beam)" />
    <g filter="url(#k-shadow)">
      <path d="M232 112C192 166 154 226 122 290H274C288 268 302 250 310 230 322 200 336 172 366 146L330 96Z" fill="url(#k-grip)" />
      <path d="M318 176c10 6 8 18 0 30-6 10-10 18-18 24-4-16 4-38 18-54Z" fill="#070707" />
      <path d="M220 88C214 44 262 14 330 10c62-3 124 12 134 46 5 22-2 62-18 82-12 14-40 18-78 14-36-3-66 0-100-18-26-10-44-24-48-46Z" fill="url(#k-body)" />
      <path d="M224 80C262 46 330 52 360 82c14 18 12 46 4 68-32-2-62 0-96-16-26-10-42-26-44-54Z" fill="#1b1b1c" opacity=".75" />
      <path d="M452 62c8-4 13 0 13 10-1 22-6 44-16 60-6 7-12 4-11-6 2-24 6-48 14-64Z" fill="#7d1515" />
      <path d="M262 34C300 18 370 16 424 32" fill="none" stroke="#8b8b8d" strokeWidth="5" strokeLinecap="round" opacity=".55" />
      <path d="M246 150C212 196 178 244 156 286" fill="none" stroke="#77777a" strokeWidth="6" strokeLinecap="round" opacity=".3" />
    </g>
    <g stroke="#2fa84f" strokeWidth="12" strokeLinecap="round"><path d="m935 32 18-15M946 75l27-4M942 119l26 10" /></g>
  </svg>;
}

/** Fundo de supermercado desfocado. */
export function StoreBackdrop() {
  const tones = ['#f2b8a0', '#f7d774', '#a9cf8f', '#e88f86', '#f3e3c0', '#9cc7de', '#f0a860'];
  return <svg viewBox="0 0 1112 540" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id="k-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f3f6fb" /><stop offset=".45" stopColor="#f7f8fa" /><stop offset="1" stopColor="#e9e2da" /></linearGradient><filter id="k-blur"><feGaussianBlur stdDeviation="16" /></filter></defs>
    <rect width="1112" height="540" fill="url(#k-sky)" />
    <g filter="url(#k-blur)" opacity=".42">
      {[0, 1, 2, 3, 4].map(r => Array.from({ length: 7 }, (_, i) => {
        const y = 170 + r * 72; const w = 44 - i * 4; const x = i * 40;
        return <g key={`${r}-${i}`} fill={tones[(r * 3 + i) % tones.length]}><rect x={x} y={y + i * 6} width={w} height={50 - i * 5} /><rect x={1112 - x - w} y={y + i * 6} width={w} height={50 - i * 5} /></g>;
      }))}
      <path d="M430 540 520 300h80l90 240Z" fill="#efe7dc" />
    </g>
  </svg>;
}

export function Leaf() {
  return <svg viewBox="0 0 140 104" aria-hidden="true">
    <defs><linearGradient id="k-leaf" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#7ed321" /><stop offset="1" stopColor="#1d8a17" /></linearGradient></defs>
    <path d="M66 100C62 78 60 66 40 40M66 100C68 74 78 50 104 26M66 100c10-12 26-16 50-14" fill="none" stroke="#2b8a1c" strokeWidth="4" strokeLinecap="round" />
    <path d="M2 4c34 2 60 22 62 74C28 72 8 48 2 4ZM118 6c4 38-14 66-48 72C68 40 84 16 118 6ZM138 98c-20 6-42 6-60-6 14-22 40-20 60 6Z" fill="url(#k-leaf)" />
  </svg>;
}

export function PixMark() {
  return <svg viewBox="0 0 200 80" role="img" aria-label="Pix">
    <g fill="#32bcad"><path d="M40 2c3 0 6 1 8 3l13 13h-4c-4 0-7 1-9 4l-8 8-8-8c-3-3-5-4-9-4h-4L32 5c2-2 5-3 8-3ZM40 78c-3 0-6-1-8-3L19 62h4c4 0 6-1 9-4l8-8 8 8c2 3 5 4 9 4h4L48 75c-2 2-5 3-8 3Z" /><path d="m14 23 9 0c3 0 4 1 6 3l11 10 11-10c2-2 3-3 6-3h9l9 9c4 4 4 12 0 16l-9 9h-9c-3 0-4-1-6-3L40 44 29 54c-2 2-3 3-6 3h-9l-9-9c-4-4-4-12 0-16Z" /></g>
    <g fill="none" stroke="#939598" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"><path d="M98 72V34c0-8 5-12 12-12h9c8 0 13 5 13 13v7c0 8-5 13-13 13h-12M147 24v31M161 22c6 0 8 2 11 6l8 10c3 4 6 6 12 6M192 22c-6 0-9 2-12 6l-8 20c-3 5-5 7-11 7" /></g>
    <path d="m147 8 4 4-4 4-4-4Z" fill="#32bcad" />
  </svg>;
}

export function CardMark() {
  return <svg viewBox="0 0 88 62" aria-hidden="true"><rect width="88" height="62" rx="7" fill="#1d3f7c" /><path d="M0 22h88v10H0z" fill="#2c5aa6" opacity=".7" /><rect x="8" y="18" width="24" height="9" rx="2" fill="#a9d3f2" /><circle cx="65" cy="48" r="10" fill="#e8412f" /><circle cx="77" cy="48" r="10" fill="#f79e1b" /></svg>;
}

const CART = 'M2 6h9l10 34h30l9-26H15';
export function CartMark() {
  return <svg viewBox="0 0 64 60" aria-hidden="true"><path d="M2 5h8c2 0 3 1 4 3l2 5h44c2 0 3 1 2 4l-7 21c-1 2-2 3-4 3H22l2 5h28" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" /><path d="M17 14h43l-7 24H23Z" fill="currentColor" /><circle cx="26" cy="54" r="5" fill="currentColor" /><circle cx="48" cy="54" r="5" fill="currentColor" /></svg>;
}
export function EmptyCart() {
  return <svg viewBox="0 0 140 92" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
    <g transform="translate(38 4) scale(1.6)" strokeWidth="3.4"><path d={CART} /><path d="M18 23h38M20 32h33M29 14l2 26M39 14v26M49 14l-3 26" strokeWidth="2.2" /><path d="M21 40l-3 6h32" /></g>
    <circle cx="70" cy="84" r="5" /><circle cx="114" cy="84" r="5" /><g strokeWidth="5" opacity=".6"><path d="M18 26h22M4 44h34M20 62h24" /></g>
  </svg>;
}
