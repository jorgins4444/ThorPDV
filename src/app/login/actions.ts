'use server';

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

const SESSION_COOKIE = 'thorpdv_test_session';

const loginErrors: Record<string,string> = {
  temporarily_locked: 'Acesso temporariamente bloqueado após várias tentativas. Tente novamente em alguns minutos.',
  license_suspended: 'A licença desta empresa está bloqueada no ThorControl. Entre em contato com o suporte para regularização.',
  license_cancelled: 'A licença desta empresa foi cancelada. Entre em contato com o suporte.',
  license_expired: 'A licença desta empresa expirou. Entre em contato com o suporte para renovação.',
  license_inactive: 'A licença desta empresa não está ativa.',
  license_not_found: 'Não foi encontrada uma licença válida para esta empresa.',
};

export async function login(formData: FormData) {
  const email = String(formData.get('email') ?? '').trim();
  const password = String(formData.get('password') ?? '');

  // Só o totem pede para voltar a ele depois do login; qualquer outro valor é ignorado.
  const toTotem = formData.get('next') === '/totem';
  const back = toTotem ? '&next=/totem' : '';

  if (!email || !password) {
    redirect(`/login?error=Informe%20email%20e%20senha${back}`);
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('temp_login', {
    p_email: email,
    p_password: password,
  });

  const result = data as {
    ok?: boolean;
    error?: string;
    session_token?: string;
    must_change_password?: boolean;
  } | null;

  if (error || !result?.ok || !result.session_token) {
    const message = result?.error && loginErrors[result.error]
      ? loginErrors[result.error]
      : 'Email ou senha inválidos.';
    redirect(`/login?error=${encodeURIComponent(message)}${back}`);
  }

  // No subdomínio de uma base, só entram usuários dessa base.
  const host = (await headers()).get('host') ?? '';
  const { data: hostData } = await supabase.rpc('erp_session_host_check', { p_token: result.session_token, p_host: host });
  const hostCheck = hostData as { ok?: boolean; allowed?: boolean } | null;
  if (hostCheck?.ok && hostCheck.allowed === false) {
    await supabase.rpc('temp_logout', { p_token: result.session_token });
    redirect(`/login?error=${encodeURIComponent('Este usuário não pertence a esta empresa. Use o endereço da sua empresa.')}`);
  }

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, result.session_token, {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 8,
  });

  if (result.must_change_password) {
    redirect('/change-password');
  }

  redirect(toTotem ? '/totem' : '/dashboard');
}
