import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '@/lib/supabase/config';
import { moduleAllowed } from '@/lib/license-modules';
import { encodeHeaderValue, resolveHostTenant, TENANT_NAME_HEADER, TENANT_SUBDOMAIN_HEADER, type HostTenant } from '@/lib/tenant/host';

const SESSION_COOKIE = 'thorpdv_test_session';

type SessionStatus = { ok?: boolean; must_change_password?: boolean };
type LicenseInfo = { ok?: boolean; status?: string; modules?: Record<string, boolean> };

/** Telas que exigem sessão do Thor Gestão: o painel e o totem do operador. */
const isPrivate = (pathname: string) => pathname.startsWith('/dashboard') || pathname === '/totem';

function licensedModule(pathname: string) {
  if (pathname === '/totem') return 'sales';
  if (/^\/dashboard\/(clientes|fornecedores|perfis-pdv|usuarios-pdv|perfis-adm|usuarios-adm)/.test(pathname)) return 'people';
  if (pathname.startsWith('/dashboard/vendas')) return 'sales';
  if (pathname.startsWith('/dashboard/varejo-digital')) return 'digital_retail';
  if (pathname.startsWith('/dashboard/autoatendimento')) return 'self_service';
  if (/^\/dashboard\/(produtos|grupos|classes|modificadores)/.test(pathname)) return 'products';
  if (pathname.startsWith('/dashboard/tabelas-precos') || pathname.startsWith('/dashboard/promocoes')) return 'pricing';
  if (pathname.startsWith('/dashboard/estoque/producao')) return 'production';
  if (pathname.startsWith('/dashboard/compras')) return 'purchases';
  if (pathname.startsWith('/dashboard/estoque')) return 'stock';
  if (pathname.startsWith('/dashboard/financeiro')) return 'finance';
  if (pathname.startsWith('/dashboard/fiscal')) return 'fiscal';
  if (pathname.startsWith('/dashboard/integracoes')) return 'integrations';
  if (pathname.startsWith('/dashboard/relatorios')) return 'reports';
  if (pathname.startsWith('/dashboard/atendimento')) return 'support';
  if (pathname.startsWith('/dashboard/administrativo/pdvs') || pathname.startsWith('/dashboard/administrativo/pdv-desktop') || pathname.startsWith('/dashboard/pdv/caixa')) return 'pdv';
  if (pathname.startsWith('/dashboard/administrativo') || pathname.startsWith('/dashboard/configuracoes')) return 'administration';
  return null;
}

function redirectTo(request: NextRequest, pathname: string, params: Record<string, string> = {}) {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  url.search = '';
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return NextResponse.redirect(url);
}

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  // Cabeçalhos de base só podem vir daqui, nunca do navegador.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete(TENANT_NAME_HEADER);
  requestHeaders.delete(TENANT_SUBDOMAIN_HEADER);
  let response = NextResponse.next({ request: { headers: requestHeaders } });

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll() { return request.cookies.getAll(); },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request: { headers: requestHeaders } });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const host = request.headers.get('host') ?? '';
  const tenant: HostTenant = await resolveHostTenant(host, async value => {
    const { data, error } = await supabase.rpc('tenant_resolve_host', { p_host: value });
    if (error) throw error;
    return data;
  });

  // Subdomínio sem base cadastrada.
  if (tenant.kind === 'unknown') {
    return NextResponse.rewrite(new URL('/base-nao-encontrada', request.url), { status: 404 });
  }

  // Endereço de uma loja do Varejo Digital: a página inicial é a vitrine; o resto do Thor Gestão não abre aqui.
  if (tenant.kind === 'store') {
    if (pathname === '/') return NextResponse.rewrite(new URL(`/loja/${tenant.slug}`, request.url), { request: { headers: requestHeaders } });
    return redirectTo(request, '/');
  }

  if (tenant.kind === 'tenant') {
    requestHeaders.set(TENANT_NAME_HEADER, encodeHeaderValue(tenant.name));
    requestHeaders.set(TENANT_SUBDOMAIN_HEADER, tenant.subdomain);
    response = NextResponse.next({ request: { headers: requestHeaders } });
    // No endereço de uma base, a página inicial é o login.
    if (pathname === '/') return redirectTo(request, '/login');
  }

  if (pathname === '/') return response;

  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const moduleKey = isPrivate(pathname) ? licensedModule(pathname) : null;
  let tempStatus: SessionStatus | null = null;
  let license: LicenseInfo | null = null;
  let hostAllowed = true;
  let hasSupabaseUser = false;

  if (token) {
    const [statusResult, licenseResult, hostResult] = await Promise.all([
      supabase.rpc('temp_session_status', { p_token: token }),
      moduleKey ? supabase.rpc('erp_license_get', { p_token: token }) : Promise.resolve({ data: null }),
      tenant.kind === 'tenant' && isPrivate(pathname)
        ? supabase.rpc('erp_session_host_check', { p_token: token, p_host: host })
        : Promise.resolve({ data: null }),
    ]);
    tempStatus = statusResult.data as SessionStatus | null;
    license = licenseResult.data as LicenseInfo | null;
    const hostCheck = hostResult.data as { ok?: boolean; allowed?: boolean } | null;
    if (hostCheck?.ok && hostCheck.allowed === false) hostAllowed = false;
  }

  const hasTempSession = Boolean(tempStatus?.ok);
  const mustChangePassword = Boolean(tempStatus?.must_change_password);

  // A sessão temporária é o caminho principal do Thor Gestão; só consulta o Auth se ela não existir.
  if (!hasTempSession) {
    const { data: { user } } = await supabase.auth.getUser();
    hasSupabaseUser = Boolean(user);
  }

  if (isPrivate(pathname)) {
    // O totem usa só a sessão do Thor Gestão e volta para ele depois do login.
    if (pathname === '/totem' && !hasTempSession) return redirectTo(request, '/login', { next: '/totem' });
    if (!hasSupabaseUser && !hasTempSession) return redirectTo(request, '/login');
    if (hasTempSession && !hostAllowed) {
      const res = redirectTo(request, '/login', { error: 'Este acesso pertence a outra empresa. Entre com um usuário desta empresa.' });
      res.cookies.delete(SESSION_COOKIE);
      return res;
    }
    if (!hasSupabaseUser && hasTempSession && mustChangePassword) return redirectTo(request, '/change-password');
    if (moduleKey && token && hasTempSession) {
      const active = license?.ok && (license.status === 'active' || license.status === 'trial');
      // Mesma regra do menu (src/lib/license-modules.ts).
      if (!active || !moduleAllowed(license?.modules, moduleKey)) return redirectTo(request, '/dashboard', { license_blocked: moduleKey });
    }
  }

  if (pathname === '/change-password') {
    if (hasSupabaseUser) return redirectTo(request, '/dashboard');
    if (!hasTempSession) return redirectTo(request, '/login');
    if (!mustChangePassword) return redirectTo(request, '/dashboard');
  }

  if (pathname === '/login') {
    if (hasSupabaseUser || (hasTempSession && !mustChangePassword)) return redirectTo(request, '/dashboard');
    if (hasTempSession && mustChangePassword) return redirectTo(request, '/change-password');
  }

  return response;
}

// Só as rotas do Thor Gestão, o totem do operador e a página inicial (para o subdomínio de base). Site, API, Autoatendimento (tem chave própria) e ThorControl ficam de fora.
export const config = { matcher: ['/', '/login', '/change-password', '/dashboard/:path*', '/totem'] };
