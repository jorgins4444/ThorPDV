import type { ReactNode } from 'react';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { ErpShellFrame, type ErpIdentity } from './[...slug]/erp-shell-frame';
import './[...slug]/module.css';

const SESSION_COOKIE = 'thorpdv_test_session';

/**
 * Identidade da sessão para o cabeçalho e o rodapé do menu.
 * Usa a RPC `erp_session_identity` (migration 20261221120000). Enquanto ela não
 * existir no banco, ou se falhar, o shell mostra textos neutros.
 */
async function loadIdentity(): Promise<ErpIdentity | null> {
  try {
    const token = (await cookies()).get(SESSION_COOKIE)?.value;
    if (!token) return null;
    const supabase = await createClient();
    const { data, error } = await supabase.rpc('erp_session_identity', { p_token: token });
    if (error || !data || (data as { ok?: boolean }).ok !== true) return null;
    const row = data as { email?: string | null; company_name?: string | null; branch_name?: string | null; is_headquarters?: boolean | null };
    return {
      email: row.email ?? null,
      companyName: row.company_name ?? null,
      branchName: row.branch_name ?? null,
      isHeadquarters: row.is_headquarters === true,
    };
  } catch {
    return null;
  }
}

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const identity = await loadIdentity();
  return <ErpShellFrame identity={identity}>{children}</ErpShellFrame>;
}
