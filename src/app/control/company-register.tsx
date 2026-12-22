'use client';

import { FormEvent, useMemo, useState } from 'react';
import { controlCreateCustomer, controlTenantNicheSet } from './actions';
import { SCREEN_NAMES } from './niche-picker';
import { Icon, MODULE_ICON, NICHE_LOOK } from './control-icons';
import { NICHES, findNiche, nicheHiddenScreens, nicheLabel, nicheModules, nicheTemplate } from '@/lib/niches';

type Row = Record<string, unknown>;
const text = (v: unknown) => v == null ? '' : String(v);
const num = (v: unknown) => Number(v || 0);
const digits = (v: string) => v.replace(/\D/g, '');
const money = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** Módulos que nascem desligados: só valem quando o ThorControl liga. */
const OPT_IN_MODULES = new Set(['branches', 'digital_retail', 'self_service']);
export const MODULES = [
  ['people', 'Pessoas', 'Clientes, fornecedores e usuários'], ['sales', 'Vendas', 'Operações, vendas e caixas'], ['products', 'Produtos', 'Cadastro e ficha técnica'],
  ['pricing', 'Tabela de Preços', 'Tabelas, promoções e ajustes'], ['stock', 'Estoque', 'Movimentações, inventário e transferências'], ['purchases', 'Compras', 'Entradas e compras'],
  ['finance', 'Financeiro', 'Receber, pagar e conciliação'], ['fiscal', 'Fiscal', 'NF-e e NFC-e'], ['production', 'Produção', 'Cozinha e produção sob demanda'],
  ['reports', 'Relatórios', 'Relatórios gerenciais'], ['administration', 'Administrativo', 'Empresa, Matriz e configurações'], ['branches', 'Lojas / Filiais', 'Unidades além da Matriz'],
  ['integrations', 'Integrações', 'Integrações externas'], ['support', 'Atendimento', 'Chamados e mensagens'], ['pdv', 'ThorPDV', 'Frente de caixa Desktop'],
  ['digital_retail', 'Varejo Digital', 'Loja online com pedido no WhatsApp'], ['self_service', 'Autoatendimento', 'Totem em que o cliente faz o pedido'],
] as const;
const defaultModules = () => Object.fromEntries(MODULES.map(([k]) => [k, !OPT_IN_MODULES.has(k)])) as Record<string, boolean>;

const blank = {
  cnpj: '', legal_name: '', trade_name: '', state_registration: '', municipal_registration: '', tax_regime: '', company_email: '', phone: '',
  postal_code: '', street: '', number: '', complement: '', district: '', city: '', state: '', ibge_city_code: '', branch_name: 'Matriz',
  admin_email: '', contact: '', responsible: '', license_status: 'trial', management_user_limit: '5', pdv_terminal_limit: '1', branch_limit: '1', expires_at: '', notes: '',
};
type Form = typeof blank;

const errors: Record<string, string> = {
  invalid_cnpj: 'CNPJ inválido.', cnpj_already_registered: 'Este CNPJ já possui uma base cadastrada.', admin_email_already_in_use: 'Este e-mail de administrador já está em uso.',
  admin_email_required: 'Informe o e-mail do administrador.', legal_name_required: 'Informe a razão social.', invalid_tax_regime: 'Selecione um CRT válido.', invalid_postal_code: 'CEP inválido.', invalid_state: 'UF inválida.',
};

const TABS = [
  ['cr-empresa', 'Dados da Empresa', 'building'], ['cr-licenca', 'Licença e Configurações', 'shield'], ['cr-nicho', 'Segmento / Nicho', 'cube'],
  ['cr-modulos', 'Módulos', 'puzzle'], ['cr-resumo', 'Resumo', 'bars'],
] as const;

export default function CompanyRegister({ pricing, onClose, onCreated }: { pricing: Row; onClose: () => void; onCreated: (result: Row) => void }) {
  const initialForm = (): Form => ({ ...blank, management_user_limit: String(num(pricing.included_management_users) || 5), pdv_terminal_limit: String(num(pricing.included_pdv_terminals) || 1), branch_limit: String(num(pricing.included_branches) || 1) });
  const [form, setForm] = useState<Form>(initialForm);
  const [modules, setModules] = useState<Record<string, boolean>>(defaultModules);
  const [niche, setNiche] = useState({ niche: '', segment: '' });
  const [showOthers, setShowOthers] = useState(false);
  const [tab, setTab] = useState<string>('cr-empresa');
  const [busy, setBusy] = useState(false); const [lookup, setLookup] = useState(''); const [message, setMessage] = useState('');

  const monthly = useMemo(() => {
    const base = num(pricing.base_erp_price), iu = num(pricing.included_management_users) || 5, ip = num(pricing.included_pdv_terminals) || 1, ib = num(pricing.included_branches) || 1;
    const branchTotal = modules.branches ? Math.max(Number(form.branch_limit || 1), 1) : 1;
    return base + Math.max(Number(form.management_user_limit || 0) - iu, 0) * num(pricing.extra_management_user_price) + Math.max(Number(form.pdv_terminal_limit || 0) - ip, 0) * num(pricing.extra_pdv_terminal_price) + Math.max(branchTotal - ib, 0) * num(pricing.extra_branch_price);
  }, [form.management_user_limit, form.pdv_terminal_limit, form.branch_limit, modules.branches, pricing]);

  const selected = findNiche(niche.niche);
  const hidden = [...nicheHiddenScreens(niche.niche, niche.segment)].map(path => SCREEN_NAMES[path] ?? path);
  const enabledCount = MODULES.filter(([k]) => modules[k]).length;

  function set(name: keyof Form, value: string) { setForm(f => ({ ...f, [name]: value })); }
  function pickNiche(next: { niche: string; segment: string }) {
    setNiche(next);
    const m = nicheModules(next.niche, next.segment);
    setModules(m ? { ...defaultModules(), ...m } : defaultModules());
  }
  function go(id: string) { setTab(id); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  function clear() {
    if (!window.confirm('Limpar todos os campos do cadastro?')) return;
    setForm(initialForm()); setModules(defaultModules()); setNiche({ niche: '', segment: '' }); setMessage('');
  }

  async function lookupCnpj() {
    const cnpj = digits(form.cnpj);
    if (cnpj.length !== 14) { setMessage('Digite os 14 dígitos do CNPJ.'); return; }
    setLookup('cnpj'); setMessage('');
    try {
      const r = await fetch(`/api/lookup/cnpj?cnpj=${cnpj}`, { cache: 'no-store' }); const j = await r.json();
      if (!r.ok || !j.ok) throw new Error(j.error || 'cnpj_lookup_failed');
      const d = j.data || {};
      setForm(f => ({ ...f, cnpj, legal_name: text(d.name) || f.legal_name, trade_name: text(d.trade_name) || f.trade_name, company_email: text(d.email) || f.company_email, admin_email: f.admin_email || text(d.email), phone: text(d.phone) || f.phone, postal_code: text(d.postal_code) || f.postal_code, street: text(d.street) || f.street, number: text(d.number) || f.number, complement: text(d.complement) || f.complement, district: text(d.district) || f.district, city: text(d.city) || f.city, state: text(d.state) || f.state, ibge_city_code: text(d.ibge_city_code) || f.ibge_city_code, branch_name: f.branch_name === 'Matriz' ? (text(d.trade_name) || 'Matriz') : f.branch_name }));
      setMessage('Dados do CNPJ e endereço carregados. Revise antes de salvar.');
    } catch { setMessage('Não foi possível consultar o CNPJ agora. Você ainda pode preencher os dados manualmente.'); } finally { setLookup(''); }
  }
  async function lookupCep() {
    const cep = digits(form.postal_code); if (cep.length !== 8) return;
    setLookup('cep');
    try {
      const r = await fetch(`/api/lookup/cep?cep=${cep}`, { cache: 'no-store' }); const j = await r.json();
      if (r.ok && j.ok) { const d = j.data || {}; setForm(f => ({ ...f, postal_code: cep, street: text(d.street) || f.street, complement: text(d.complement) || f.complement, district: text(d.district) || f.district, city: text(d.city) || f.city, state: text(d.state) || f.state, ibge_city_code: text(d.ibge_city_code) || f.ibge_city_code })); }
    } finally { setLookup(''); }
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setMessage('');
    try {
      const payload = { ...form, cnpj: digits(form.cnpj), postal_code: digits(form.postal_code), state: form.state.toUpperCase(), modules };
      const r = await controlCreateCustomer(payload);
      if (!r.ok) throw new Error(text(r.error || 'customer_create_failed'));
      if (niche.niche && r.tenant_id) {
        const n = await controlTenantNicheSet(text(r.tenant_id), niche.niche, niche.segment, nicheTemplate(niche.niche, niche.segment));
        if (!n.ok) (r as Row).niche_warning = text(n.error);
      }
      onCreated(r as Row);
    } catch (err) {
      const code = String((err as Error).message || err);
      setMessage(errors[code] || `Não foi possível criar a base: ${code}`);
      document.querySelector('.cr-page')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } finally { setBusy(false); }
  }

  const field = (name: keyof Form, label: string, props: Record<string, unknown> = {}, icon?: string) => (
    <label className="cr-field">
      <span>{label}</span>
      <div className={icon ? 'cr-input has-icon' : 'cr-input'}>
        {icon && <Icon name={icon} size={18} />}
        <input name={name} value={form[name]} onChange={e => set(name, e.target.value)} {...props} />
      </div>
    </label>
  );

  return (
    <form className="cr-page" onSubmit={submit}>
      <header className="cr-hero">
        <span className="cr-hero-icon"><Icon name="building" size={30} /></span>
        <div>
          <h1>Cadastro de Empresa / Matriz</h1>
          <p>Configure os dados da empresa, escolha o segmento e gerencie a licença.</p>
        </div>
        <div className="cr-hero-actions">
          <button type="button" className="cr-btn dark" onClick={clear}><Icon name="refresh" size={18} />Limpar</button>
          <button type="submit" className="cr-btn violet" disabled={busy}><Icon name="save" size={18} />{busy ? 'Salvando…' : 'Salvar'}</button>
          <button type="button" className="cr-btn dark" onClick={onClose}><Icon name="x" size={18} />Cancelar</button>
        </div>
      </header>

      <nav className="cr-tabs" aria-label="Seções do cadastro">
        {TABS.map(([id, label, icon]) => (
          <button key={id} type="button" className={tab === id ? 'on' : ''} onClick={() => go(id)}><Icon name={icon} size={19} />{label}</button>
        ))}
      </nav>

      {message && <div className="cr-message">{message}</div>}

      <div className="cr-row cr-row-top">
        <section className="cr-card" id="cr-empresa">
          <h2><Icon name="building" size={22} />Informações da Empresa</h2>
          <div className="cr-grid two">
            <label className="cr-field">
              <span>CNPJ *</span>
              <div className="cr-input with-action">
                <input name="cnpj" value={form.cnpj} required inputMode="numeric" placeholder="00.000.000/0000-00" onChange={e => set('cnpj', e.target.value)} onBlur={() => { if (digits(form.cnpj).length === 14 && !form.legal_name) void lookupCnpj(); }} />
                <button type="button" onClick={lookupCnpj} disabled={lookup === 'cnpj'} aria-label="Consultar CNPJ" title="Consultar CNPJ"><Icon name={lookup === 'cnpj' ? 'refresh' : 'search'} size={18} /></button>
              </div>
            </label>
            {field('legal_name', 'Razão Social *', { required: true, placeholder: 'Digite a razão social da empresa' })}
            {field('trade_name', 'Nome Fantasia', { placeholder: 'Digite o nome fantasia' })}
            {field('state_registration', 'Inscrição Estadual', { placeholder: 'Digite a inscrição estadual' })}
            {field('municipal_registration', 'Inscrição Municipal', { placeholder: 'Digite a inscrição municipal' })}
            <label className="cr-field">
              <span>CRT / Regime Tributário</span>
              <div className="cr-input">
                <select name="tax_regime" value={form.tax_regime} onChange={e => set('tax_regime', e.target.value)}>
                  <option value="">Selecione...</option><option value="1">1 - Simples Nacional</option><option value="2">2 - Simples Nacional, excesso sublimite</option><option value="3">3 - Regime Normal</option><option value="4">4 - MEI</option>
                </select>
              </div>
            </label>
            {field('company_email', 'E-mail da Empresa', { type: 'email', placeholder: 'contato@empresa.com' }, 'mail')}
            {field('phone', 'Telefone', { placeholder: '(86) 99999-9999' }, 'phone')}
          </div>
          <h3>Endereço da Matriz</h3>
          <div className="cr-grid three">
            {field('postal_code', 'CEP', { inputMode: 'numeric', placeholder: '00000-000', onBlur: () => void lookupCep() })}
            {field('street', 'Rua / Logradouro')}
            {field('number', 'Número')}
            {field('complement', 'Complemento')}
            {field('district', 'Bairro')}
            {field('city', 'Cidade')}
            {field('state', 'UF', { maxLength: 2 })}
            {field('ibge_city_code', 'Código IBGE')}
            {field('branch_name', 'Nome da filial inicial')}
          </div>
          <h3>Contato</h3>
          <div className="cr-grid two">
            {field('contact', 'Contato principal')}
            {field('responsible', 'Responsável')}
          </div>
        </section>

        <section className="cr-card" id="cr-licenca">
          <h2><Icon name="shield" size={22} />Licença e Acesso</h2>
          <div className="cr-grid two">
            <label className="cr-field">
              <span>Status da Licença</span>
              <div className={`cr-input status ${form.license_status}`}>
                <i><Icon name="check" size={14} /></i>
                <select name="license_status" value={form.license_status} onChange={e => set('license_status', e.target.value)}>
                  <option value="trial">Teste</option><option value="active">Ativa</option>
                </select>
              </div>
            </label>
            {field('management_user_limit', 'Usuários Permitidos', { type: 'number', min: 1 }, 'users')}
            {field('pdv_terminal_limit', 'Terminais ThorPDV', { type: 'number', min: 0 }, 'monitor')}
            <label className="cr-field">
              <span>Total de Lojas / Unidades</span>
              <div className="cr-input has-icon">
                <Icon name="store" size={18} />
                <input name="branch_limit" type="number" min="1" value={form.branch_limit} onChange={e => { set('branch_limit', e.target.value); if (Number(e.target.value) > 1) setModules(m => ({ ...m, branches: true })); }} />
              </div>
            </label>
            {field('expires_at', 'Validade da Licença', { type: 'date' }, 'calendar')}
            {field('admin_email', 'E-mail do administrador *', { type: 'email', required: true, placeholder: 'admin@empresa.com' }, 'key')}
          </div>
          <p className="cr-hint">O e-mail do administrador é o login do Thor Gestão. Uma senha temporária é gerada, e a troca é exigida no primeiro acesso.</p>
          <div className="cr-monthly">
            <i><Icon name="check" size={16} /></i>
            <span>Mensalidade Calculada</span>
            <strong>{money(monthly)}</strong>
          </div>
        </section>
      </div>

      <div className="cr-row cr-row-mid">
        <section className="cr-card" id="cr-nicho">
          <h2><Icon name="cube" size={24} />Segmento / Nicho da Empresa</h2>
          <p className="cr-sub">Escolha o nicho de atuação da empresa para ativar os recursos específicos.</p>
          <div className="cr-niches">
            {NICHES.filter(n => n.group === 'principal' || showOthers || n.id === niche.niche).map(n => {
              const look = NICHE_LOOK[n.id] ?? { emoji: '•', tone: '#5b3df5' };
              const on = niche.niche === n.id;
              return (
                <button key={n.id} type="button" className={on ? 'cr-niche on' : 'cr-niche'} style={{ ['--tone' as string]: look.tone }} onClick={() => pickNiche(on ? { niche: '', segment: '' } : { niche: n.id, segment: '' })} aria-pressed={on}>
                  <span className="cr-niche-emoji" aria-hidden="true">{look.emoji}</span>
                  <span className="cr-niche-text"><b>{n.name}</b><small>{n.description}</small></span>
                  {on && <i className="cr-niche-check"><Icon name="check" size={13} /></i>}
                </button>
              );
            })}
          </div>
          <div className="cr-niche-foot">
            <button type="button" className="cr-link" onClick={() => setShowOthers(v => !v)}>{showOthers ? 'Mostrar só os nichos principais' : `Ver outros nichos (${NICHES.filter(n => n.group === 'outros').length})`}</button>
            <span>{selected ? `Selecionado: ${nicheLabel(niche.niche, niche.segment)}` : 'Nenhum nicho: a base fica Completa, com todos os módulos e telas.'}</span>
          </div>
          {selected && (
            <div className="cr-segments">
              <span>Subcategoria</span>
              <div>
                <button type="button" className={niche.segment === '' ? 'on' : ''} onClick={() => pickNiche({ niche: niche.niche, segment: '' })}>Geral</button>
                {selected.segments.map(s => (
                  <button key={s.id} type="button" className={niche.segment === s.id ? 'on' : ''} onClick={() => pickNiche({ niche: niche.niche, segment: s.id })}>{s.name}</button>
                ))}
              </div>
              {hidden.length > 0 && <p>Telas fora do menu para este nicho: {hidden.join(', ')}.</p>}
            </div>
          )}
        </section>

        <section className="cr-card" id="cr-modulos">
          <h2><Icon name="puzzle" size={24} />Módulos Habilitados</h2>
          <p className="cr-sub">Selecione os módulos que estarão disponíveis para esta empresa.</p>
          <ul className="cr-modules">
            {MODULES.map(([k, n, d]) => (
              <li key={k} className={modules[k] ? 'on' : ''}>
                <label>
                  <input type="checkbox" checked={!!modules[k]} onChange={e => setModules(m => ({ ...m, [k]: e.target.checked }))} />
                  <Icon name={MODULE_ICON[k] ?? 'cube'} size={17} />
                  <span><b>{n}</b><small>{d}</small></span>
                  <i className="cr-switch" aria-hidden="true" />
                </label>
              </li>
            ))}
          </ul>
          <div className="cr-note"><Icon name="info" size={20} />Os módulos podem ser alterados conforme o plano contratado.</div>
        </section>
      </div>

      <div className="cr-row cr-row-bottom">
        <section className="cr-card">
          <h2><Icon name="info" size={22} />Observações</h2>
          <textarea className="cr-notes" name="notes" rows={4} value={form.notes} onChange={e => set('notes', e.target.value)} placeholder="Informações adicionais sobre a empresa, contrato ou observações internas..." />
          <p className="cr-hint">CNPJ, dados da empresa e endereço ficam gravados na Matriz e são reaproveitados no Thor Gestão e no ThorFiscal.</p>
        </section>
        <section className="cr-card" id="cr-resumo">
          <h2><Icon name="bolt" size={22} />Resumo e Ações</h2>
          <dl className="cr-summary">
            <div><dt>Empresa</dt><dd>{form.trade_name || form.legal_name || '—'}</dd></div>
            <div><dt>Nicho</dt><dd>{nicheLabel(niche.niche, niche.segment)}</dd></div>
            <div><dt>Módulos</dt><dd>{enabledCount} de {MODULES.length}</dd></div>
            <div><dt>Mensalidade</dt><dd>{money(monthly)}</dd></div>
          </dl>
          <div className="cr-quick">
            <button type="button" className="cr-btn navy" onClick={() => go('cr-modulos')}><Icon name="bars" size={17} />Ver módulos</button>
            <button type="button" className="cr-btn violet" onClick={lookupCnpj} disabled={lookup === 'cnpj'}><Icon name="refresh" size={17} />Sincronizar CNPJ</button>
            <button type="submit" className="cr-btn green" disabled={busy}><Icon name="check" size={17} />{busy ? 'Salvando…' : 'Salvar Tudo'}</button>
          </div>
        </section>
      </div>
    </form>
  );
}
