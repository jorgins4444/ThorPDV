import { ART } from './art';
import { KioskApp } from './kiosk-app';

/** Página sem dados da loja: tudo vem depois, com a chave do aparelho. */
export default function Page() {
  return <>
    {Object.values(ART).map(href => <link key={href} rel="preload" as="image" href={href} />)}
    <KioskApp version={process.env.VERCEL_GIT_COMMIT_SHA ?? ''} />
  </>;
}
