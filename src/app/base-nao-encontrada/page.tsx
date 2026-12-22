import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Endereço não encontrado | Thor Gestão', robots: { index: false } };

/** Mostrada pelo proxy quando o subdomínio não pertence a nenhuma base cadastrada. */
export default function BaseNaoEncontradaPage() {
  return (
    <main className="auth-wrap">
      <section className="card auth-card">
        <h1>Endereço não encontrado</h1>
        <p className="muted">
          Este endereço não pertence a nenhuma empresa cadastrada no Thor Gestão. Confira o endereço recebido na implantação ou fale com o suporte.
        </p>
      </section>
    </main>
  );
}
