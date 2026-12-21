import { AuthLayout, authStyles as styles } from '../auth-layout';
import { changePassword } from './actions';

export default async function ChangePasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;

  return (
    <AuthLayout title="Defina sua nova senha" lead="Por segurança, troque a senha temporária antes de acessar o dashboard." error={params.error}>
      <form className={styles.form}>
        <div className={styles.field}>
          <label htmlFor="newPassword">Nova senha</label>
          <input id="newPassword" name="newPassword" type="password" minLength={8} autoComplete="new-password" required />
        </div>
        <div className={styles.field}>
          <label htmlFor="confirmPassword">Confirmar nova senha</label>
          <input id="confirmPassword" name="confirmPassword" type="password" minLength={8} autoComplete="new-password" required />
        </div>
        <button className={styles.submit} formAction={changePassword}>Salvar e entrar</button>
      </form>
    </AuthLayout>
  );
}
