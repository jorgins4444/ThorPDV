import { Noto_Sans } from 'next/font/google';

// Baixada na publicação e servida pelo próprio sistema: funciona sem internet.
export const totemFont = Noto_Sans({ subsets: ['latin'], style: ['normal', 'italic'], axes: ['wdth'], variable: '--font-totem' });
