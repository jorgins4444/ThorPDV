import { AuthLayout, authStyles as styles } from '../auth-layout';
import { headers } from 'next/headers';
import { decodeHeaderValue, TENANT_NAME_HEADER } from '@/lib/tenant/host';
import { login } from './actions';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; message?: string; next?: string }>;
}) {
  const params = await searchParams;
  // Nome da empresa quando o acesso vem pelo subdomínio da base (gravado pelo proxy).
  const tenantName = decodeHeaderValue((await headers()).get(TENANT_NAME_HEADER));

  return (
    <AuthLayout
      title={tenantName ? `Acessar ${tenantName}` : 'Acessar Thor Gestão'}
      lead="Entre com o e-mail cadastrado pelo ThorControl. No primeiro acesso, use a senha temporária recebida na implantação; o sistema solicitará a criação de uma nova senha."
      error={params.error}
      notice={params.message}
    >
      <form className={styles.form}>
        {params.next === '/totem' && <input type="hidden" name="next" value="/totem" />}
        <div className={styles.field}>
          <label htmlFor="email">E-mail</label>
          <input id="email" name="email" type="email" autoComplete="username" required autoFocus placeholder="administrador@empresa.com.br" />
        </div>
        <div className={styles.field}>
          <label htmlFor="password">Senha</label>
          <input id="password" name="password" type="password" autoComplete="current-password" minLength={8} required />
        </div>
        <button className={styles.submit} formAction={login}>Entrar</button>
      </form>
    </AuthLayout>
  );
}
