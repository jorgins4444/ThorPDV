'use client';

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { controlDomainsGet, controlMainDomainSet, controlTenantSubdomainSet } from './actions';

type TenantDomain = { tenant_id: string; name: string; subdomain: string | null; address: string | null };

const ERRORS: Record<string, string> = {
  invalid_session: 'Sessão do ThorControl expirada. Entre novamente.',
  main_domain_required: 'Informe o domínio principal.',
  invalid_main_domain: 'Domínio principal inválido. Use algo como thorgestao.com.br.',
  subdomain_required: 'Informe o subdomínio.',
  invalid_subdomain: 'Subdomínio inválido: use só letras minúsculas, números e hífen, sem hífen no início ou no fim (até 63 caracteres).',
  subdomain_reserved: 'Esse subdomínio é reservado para uso interno da plataforma.',
  subdomain_in_use: 'Esse subdomínio já é usado por outra base.',
  tenant_not_found: 'Base não encontrada.',
};

const SUBDOMAIN_RE = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;

/** Prévia local do formato aceito pelo banco (o banco valida de novo ao salvar). */
function cleanSubdomain(value: string) {
  return value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9-]+/g, '-').replace(/-{2,}/g, '-').slice(0, 63);
}

export default function DomainCenter() {
  const [mainDomain, setMainDomain] = useState('');
  const [mainDraft, setMainDraft] = useState('');
  const [tenants, setTenants] = useState<TenantDomain[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    const r = await controlDomainsGet();
    if (!r.ok) { setMessage({ kind: 'error', text: ERRORS[String(r.error)] ?? `Não foi possível carregar os domínios: ${String(r.error ?? 'erro')}` }); setLoaded(true); return; }
    const main = String(r.main_domain ?? '');
    setMainDomain(main); setMainDraft(main);
    setTenants(Array.isArray(r.tenants) ? (r.tenants as TenantDomain[]) : []);
    setDrafts({});
    setLoaded(true);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? tenants.filter(t => `${t.name} ${t.subdomain ?? ''}`.toLowerCase().includes(q)) : tenants;
  }, [tenants, search]);

  async function saveMain(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (mainDomain && mainDraft.trim() !== mainDomain && !window.confirm(`Trocar o domínio principal de ${mainDomain} para ${mainDraft.trim()}?\n\nO endereço de TODAS as bases muda junto. O DNS e o domínio na hospedagem precisam estar configurados para o novo domínio.`)) return;
    setBusy('main'); setMessage(null);
    const r = await controlMainDomainSet(mainDraft);
    setBusy(null);
    if (!r.ok) { setMessage({ kind: 'error', text: ERRORS[String(r.error)] ?? String(r.error ?? 'Falha ao salvar.') }); return; }
    setMessage({ kind: 'ok', text: `Domínio principal salvo: ${String(r.main_domain)}.` });
    await load();
  }

  async function saveTenant(t: TenantDomain) {
    const value = (drafts[t.tenant_id] ?? t.subdomain ?? '').trim();
    if (!window.confirm(`Trocar o subdomínio de ${t.name} de "${t.subdomain ?? '—'}" para "${value}"?\n\nO endereço antigo deixa de levar a esta base.`)) return;
    setBusy(t.tenant_id); setMessage(null);
    const r = await controlTenantSubdomainSet(t.tenant_id, value);
    setBusy(null);
    if (!r.ok) {
      const base = ERRORS[String(r.error)] ?? String(r.error ?? 'Falha ao salvar.');
      setMessage({ kind: 'error', text: r.suggestion ? `${base} Sugestão livre: ${String(r.suggestion)}.` : base });
      return;
    }
    setMessage({ kind: 'ok', text: `Subdomínio de ${t.name} atualizado${r.address ? `: ${String(r.address)}` : ''}.` });
    await load();
  }

  return <>
    {message && <div className={`control-alert ${message.kind}`} role={message.kind === 'error' ? 'alert' : 'status'}>{message.text}</div>}
    <section className="control-grid-two">
      <form className="control-card control-form" onSubmit={e => void saveMain(e)}>
        <div className="control-card-head"><div><small>DOMÍNIO PRINCIPAL</small><h2>Referência de todas as bases</h2></div></div>
        <p className="muted">Cada base fica em <strong>subdomínio.{mainDomain || 'dominio-principal'}</strong>. Trocar este valor muda o endereço de todas as bases de uma vez.</p>
        <div className="form-grid">
          <label>Domínio principal<input value={mainDraft} onChange={e => setMainDraft(e.target.value)} placeholder="thorgestao.com.br" autoComplete="off" spellCheck={false} required/></label>
        </div>
        <button className="control-primary" disabled={busy === 'main' || !mainDraft.trim() || mainDraft.trim() === mainDomain}>{busy === 'main' ? 'Salvando...' : 'Salvar domínio principal'}</button>
      </form>
      <div className="control-card">
        <div className="control-card-head"><div><small>COMO FUNCIONA</small><h2>Regras do subdomínio</h2></div></div>
        <ul>
          <li>Toda base nova recebe um subdomínio sugerido a partir do nome (ex.: “Loja São João” → <strong>loja-sao-joao</strong>).</li>
          <li>Se o nome já estiver em uso, entra um número no fim: <strong>loja-2</strong>, <strong>loja-3</strong>.</li>
          <li>Só letras minúsculas, números e hífen; até 63 caracteres; sem hífen no início ou no fim.</li>
          <li>Nomes internos (www, app, api, control, login…) são reservados.</li>
          <li>Toda troca de subdomínio fica registrada na auditoria da licença.</li>
        </ul>
      </div>
    </section>
    <section className="control-card">
      <div className="control-toolbar"><div><h2>Subdomínio de cada base</h2><p>Edite o subdomínio e salve. O endereço completo aparece ao lado.</p></div><input placeholder="Buscar base ou subdomínio..." value={search} onChange={e => setSearch(e.target.value)}/></div>
      <div className="control-table-wrap"><table><thead><tr><th>Base</th><th>Subdomínio</th><th>Endereço</th><th>Ações</th></tr></thead><tbody>
        {!loaded ? <tr><td colSpan={4} className="empty">Carregando...</td></tr>
          : rows.length === 0 ? <tr><td colSpan={4} className="empty">Nenhuma base encontrada.</td></tr>
          : rows.map(t => {
            const draft = drafts[t.tenant_id] ?? t.subdomain ?? '';
            const changed = draft !== (t.subdomain ?? '');
            const valid = SUBDOMAIN_RE.test(draft);
            const preview = draft && mainDomain ? `${draft}.${mainDomain}` : null;
            return <tr key={t.tenant_id}>
              <td><strong>{t.name}</strong></td>
              <td><input aria-label={`Subdomínio de ${t.name}`} value={draft} onChange={e => setDrafts(d => ({ ...d, [t.tenant_id]: cleanSubdomain(e.target.value) }))} spellCheck={false} autoComplete="off"/>{changed && !valid && <small>Formato inválido</small>}</td>
              <td>{preview ? <span>{changed ? <small>novo: </small> : null}{preview}</span> : <small>Defina o domínio principal</small>}</td>
              <td><button className="control-primary" disabled={!changed || !valid || busy === t.tenant_id} onClick={() => void saveTenant(t)}>{busy === t.tenant_id ? 'Salvando...' : 'Salvar'}</button></td>
            </tr>;
          })}
      </tbody></table></div>
    </section>
  </>;
}
