import type { Metadata } from 'next';
import { AuthLayout } from '../auth-layout';

export const metadata: Metadata = { title: 'Endereço não encontrado | Thor Gestão', robots: { index: false } };

/** Mostrada pelo proxy quando o subdomínio não pertence a nenhuma base cadastrada. */
export default function BaseNaoEncontradaPage() {
  return (
    <AuthLayout
      title="Endereço não encontrado"
      lead="Este endereço não pertence a nenhuma empresa cadastrada no Thor Gestão. Confira o endereço recebido na implantação ou fale com o suporte."
    >
      {null}
    </AuthLayout>
  );
}
