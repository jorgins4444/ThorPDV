'use client';

import { FormEvent, useMemo, useRef, useState, useTransition } from 'react';
import {
  erpClassifyReceivable,
  erpCreateReceivable,
  erpReceivableDetail,
  erpReceivableLatePreview,
  erpReceivablesList,
  erpReverseReceivable,
  erpSettleReceivable,
  type ReceivableFilters,
} from './receivables-actions';
import { ActButton, businessToday, KitIcon, KpiCards, Pager, plain, RowMenu, StatePill, TotalsBar, usePaging, type RowMenuItem, type StateTone } from './list-kit';

type Row = Record<string, unknown>;
type Props = {
  initial: Row[];
  customers: Row[];
  accounts: Row[];
  paymentMethods: Row[];
  categories: Row[];
  chartAccounts: Row[];
  costCenters: Row[];
  currentBranchId: string;
};

const money = (v: unknown) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const cents = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
const percent = (v: unknown) => Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 4 });
const text = (v: unknown) => (v == null ? '' : String(v));
const date = (v: unknown) => {
  if (!v) return '—';
  const raw = String(v);
  const d = new Date(raw.length === 10 ? `${raw}T12:00:00` : raw);
  return Number.isNaN(d.getTime()) ? raw : d.toLocaleDateString('pt-BR');
};
const dateTime = (v: unknown) => {
  if (!v) return '—';
  const d = new Date(String(v));
  return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
};
const today = businessToday;
const statusLabel = (s: unknown) => ({ open: 'Pendente', partial: 'Parcial', overdue: 'Vencido', paid: 'Quitado', cancelled: 'Estornado' }[String(s)] || String(s || '—'));
const statusTone = (s: string): StateTone => (({ open: 'ok', partial: 'info', overdue: 'bad', paid: 'info', cancelled: 'off' } as Record<string, StateTone>)[s] ?? 'off');
const titleNumber = (row: Row) => row.sale_number ? `VENDA-${text(row.sale_number)}` : 'MANUAL';
const installmentOf = (row: Row) => row.installment ? `${text(row.installment)}/${text(row.installments) || text(row.installment)}` : '1/1';
const docLabel = (s: unknown) => (String(s) === 'boleto' ? 'Boleto' : 'Crediário');
const methodLabel = (s: unknown) => ({ cash: 'Dinheiro', pix: 'PIX', credit_card: 'Cartão de crédito', debit_card: 'Cartão de débito', voucher: 'Voucher', bank_transfer: 'Transferência', bank_slip: 'Boleto' }[String(s)] || String(s || '—'));
const empty: ReceivableFilters = { customerName: '', status: '', documentType: '', customerId: '', issuedFrom: '', issuedTo: '', dueFrom: '', dueTo: '', paidFrom: '', paidTo: '' };
const errorLabel = (value: unknown) => {
  const e = String(value || 'erro');
  const map: Record<string, string> = {
    invalid_document_type: 'Selecione Boleto ou Crediário.',
    invalid_amount: 'Informe um valor maior que zero.',
    due_date_required: 'Informe o vencimento.',
    description_required: 'Informe uma descrição para o lançamento.',
    customer_not_found: 'Selecione um cliente ativo.',
    insufficient_crediario_credit: 'O cliente não possui Crédito em loja suficiente para este Crediário.',
    invalid_settlement_amount: 'Valor de recebimento inválido.',
    reversal_reason_required: 'Informe o motivo do estorno.',
    financial_entry_not_found: 'Conta não encontrada ou já estornada.',
    invalid_payment_method: 'Forma de recebimento indisponível.',
    invalid_financial_category: 'Selecione uma categoria financeira válida para receitas.',
    invalid_chart_account: 'Selecione uma conta analítica válida do Plano de Contas.',
    invalid_late_charges: 'Multa e juros não podem ser negativos.',
    receivable_not_late: 'Na data informada a parcela ainda não estava vencida. Tire a multa e os juros.',
    amount_below_late_charges: 'O valor recebido precisa ser maior que a multa e os juros. Reduza os encargos ou aumente o valor.',
    invalid_cost_center: 'Selecione um centro de custo válido.',
  };
  return map[e] || e;
};

export function ReceivablesWorkspaceV2({ initial, customers, accounts, paymentMethods, categories, chartAccounts, costCenters, currentBranchId }: Props) {
  const [rows, setRows] = useState<Row[]>(initial);
  const [filters, setFilters] = useState<ReceivableFilters>(empty);
  const [appliedFilters, setAppliedFilters] = useState<ReceivableFilters>(empty);
  const [filterOpen, setFilterOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [filterError, setFilterError] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [pending, startTransition] = useTransition();
  const [selected, setSelected] = useState<Row | null>(null);
  const [classifyTarget, setClassifyTarget] = useState<Row | null>(null);
  const [settleAmount, setSettleAmount] = useState(0);
  const [settleDate, setSettleDate] = useState(today());
  const [method, setMethod] = useState('cash');
  const [notes, setNotes] = useState('');
  const [settling, setSettling] = useState(false);
  const [late, setLate] = useState<Row | null>(null);
  const [lateFee, setLateFee] = useState(0);
  const [lateInterest, setLateInterest] = useState(0);
  const [lateLoading, setLateLoading] = useState(false);
  const [settleError, setSettleError] = useState('');
  const lateCall = useRef(0);
  const [detail, setDetail] = useState<Row | null>(null);
  const [detailLoading, setDetailLoading] = useState('');
  const [reverseTarget, setReverseTarget] = useState<Row | null>(null);
  const [reverseReason, setReverseReason] = useState('');
  const [reversing, setReversing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [newDoc, setNewDoc] = useState<'boleto' | 'crediario'>('boleto');
  const [newCustomer, setNewCustomer] = useState('');

  const activeCustomers = useMemo(() => customers.filter(c => c.active !== false), [customers]);
  const internalCash = useMemo(() => accounts.find(a => a.active !== false && String(a.account_type) === 'internal_cash'), [accounts]);
  const methods = useMemo(() => {
    const list = paymentMethods.filter(m => !['term_sale', 'store_credit'].includes(String(m.code)));
    return list.length ? list : [{ code: 'cash', name: 'Dinheiro' }];
  }, [paymentMethods]);
  const receivableCategories = useMemo(() => categories.filter(c => c.active !== false && ['receivable', 'both'].includes(text(c.entry_type))), [categories]);
  const postingAccounts = useMemo(() => chartAccounts.filter(a => a.active !== false && a.posting !== false && ['revenue'].includes(text(a.account_type))), [chartAccounts]);
  const activeCenters = useMemo(() => costCenters.filter(c => c.active !== false).slice().sort((a,b) => {
    const rank=(c:Row)=>text(c.branch_id)===currentBranchId?0:!text(c.branch_id)?1:2;
    return rank(a)-rank(b)||text(a.name).localeCompare(text(b.name),'pt-BR');
  }), [costCenters,currentBranchId]);
  const defaultCategory = useMemo(() => receivableCategories.find(c => text(c.code) === 'SALES') ?? receivableCategories[0], [receivableCategories]);
  const defaultAccount = useMemo(() => postingAccounts.find(a => text(a.id) === text(defaultCategory?.default_chart_account_id)) ?? postingAccounts[0], [postingAccounts, defaultCategory]);
  const defaultCenter = useMemo(() => activeCenters.find(c => text(c.branch_id)===currentBranchId && c.is_default===true)
    ??activeCenters.find(c => text(c.branch_id)===currentBranchId)
    ??activeCenters.find(c => !text(c.branch_id) && c.is_default===true)
    ??activeCenters[0], [activeCenters,currentBranchId]);
  const selectedCustomer = useMemo(() => activeCustomers.find(c => String(c.id) === newCustomer), [activeCustomers, newCustomer]);
  // A pesquisa filtra o que já foi carregado; período e situação consultam o servidor.
  const shown = useMemo(() => {
    const q = plain(query).trim();
    return q ? rows.filter(r => plain([r.customer, r.customer_document, r.description, titleNumber(r), docLabel(r.document_type)].join(' ')).includes(q)) : rows;
  }, [rows, query]);
  const totals = useMemo(() => {
    const day = businessToday();
    return shown.reduce<{ amount: number; paid: number; due: number; today: number; late: number }>((a, r) => {
      if (r.status === 'cancelled') return a;
      const remaining = Number(r.remaining || 0);
      a.amount += Number(r.amount || 0); a.paid += Number(r.paid_amount || 0); a.due += remaining;
      if (text(r.due_date).slice(0, 10) === day) a.today += remaining;
      if (r.status === 'overdue') a.late += 1;
      return a;
    }, { amount: 0, paid: 0, due: 0, today: 0, late: 0 });
  }, [shown]);
  const paging = usePaging(shown);
  const settleTotal = cents(Number(selected?.remaining || 0) + lateFee + lateInterest);
  const pageIds = paging.visible.map(r => text(r.id));
  const pagePicked = pageIds.length > 0 && pageIds.every(id => picked.has(id));
  const pickedRows = shown.filter(r => picked.has(text(r.id)));
  const activeFilters = useMemo(() => {
    const items: string[] = [];
    if (appliedFilters.customerName) items.push(`Nome: ${appliedFilters.customerName}`);
    if (appliedFilters.customerId) items.push(`Cliente: ${text(customers.find(c => text(c.id) === appliedFilters.customerId)?.name) || 'Selecionado'}`);
    if (appliedFilters.status) items.push(`Status: ${statusLabel(appliedFilters.status)}`);
    if (appliedFilters.documentType) items.push(docLabel(appliedFilters.documentType));
    for (const [label, from, to] of [
      ['Vencimento', appliedFilters.dueFrom, appliedFilters.dueTo],
      ['Emissão', appliedFilters.issuedFrom, appliedFilters.issuedTo],
      ['Quitação', appliedFilters.paidFrom, appliedFilters.paidTo],
    ]) {
      if (from || to) items.push(`${label}: ${from ? date(from) : 'início'} a ${to ? date(to) : 'sem limite final'}`);
    }
    return items;
  }, [appliedFilters, customers]);
  const detailTitle = (detail?.title as Row | undefined) || {};
  const detailReceipts = Array.isArray(detail?.receipts) ? detail.receipts as Row[] : [];

  const set = (key: keyof ReceivableFilters, value: string) => setFilters(v => ({ ...v, [key]: value }));
  const load = (next: ReceivableFilters = filters) => {
    for (const [label, from, to] of [
      ['vencimento', next.dueFrom, next.dueTo],
      ['emissão', next.issuedFrom, next.issuedTo],
      ['quitação', next.paidFrom, next.paidTo],
    ]) {
      if (from && to && from > to) {
        setFilterError(`No período de ${label}, a data final deve ser igual ou posterior à inicial.`);
        return;
      }
    }
    setFilterError('');
    startTransition(async () => {
      try {
        const r = await erpReceivablesList(next);
        if (r.ok) { setRows(r.data); setAppliedFilters({ ...next }); setPicked(new Set()); paging.setPage(1); setMessage(''); }
        else setFilterError(errorLabel(r.error));
      } catch {
        setFilterError('Não foi possível consultar os títulos. Tente novamente.');
      }
    });
  };
  /** Período e situação da barra: consultam assim que mudam. */
  const apply = (patch: ReceivableFilters) => { const next = { ...filters, ...patch }; setFilters(next); load(next); };
  const clear = () => { setFilters({ ...empty }); setQuery(''); load(empty); };
  const toggle = (id: string) => setPicked(current => { const next = new Set(current); if (!next.delete(id)) next.add(id); return next; });
  const togglePage = () => setPicked(current => { const next = new Set(current); pageIds.forEach(id => pagePicked ? next.delete(id) : next.add(id)); return next; });
  const reload = async () => { const r = await erpReceivablesList(appliedFilters); if (r.ok) setRows(r.data); };

  function syncAccountFromCategory(select:HTMLSelectElement){
    const category=receivableCategories.find(c=>text(c.id)===select.value);
    const account=select.form?.elements.namedItem('chart_account_id') as HTMLSelectElement|null;
    if(account&&category?.default_chart_account_id)account.value=text(category.default_chart_account_id);
  }

  async function createReceivable(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setSaving(true);
    setMessage('');
    const r = await erpCreateReceivable({
      customer_id: newCustomer,
      document_type: newDoc,
      description: String(fd.get('description') || ''),
      reference: String(fd.get('reference') || ''),
      issued_at: String(fd.get('issued_at') || today()),
      due_date: String(fd.get('due_date') || ''),
      amount: Number(fd.get('amount') || 0),
      installment: Number(fd.get('installment') || 1),
      installments: Number(fd.get('installments') || 1),
      notes: String(fd.get('notes') || ''),
      financial_category_id: String(fd.get('financial_category_id') || ''),
      chart_account_id: String(fd.get('chart_account_id') || ''),
      cost_center_id: String(fd.get('cost_center_id') || ''),
    });
    setSaving(false);
    if (!r.ok) { setMessage(errorLabel(r.error)); return; }
    setCreateOpen(false);
    setNewCustomer('');
    setNewDoc('boleto');
    setMessage(`${docLabel(r.document_type)} criado com Plano de Contas e Centro de Custo alinhados ao cadastro atual. ${newDoc === 'boleto' ? 'O título já pode entrar em Remessa/Retorno.' : 'O valor foi reservado no Crédito em loja do cliente.'}`);
    await reload();
  }

  async function classifyReceivable(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!classifyTarget) return;
    const fd = new FormData(e.currentTarget);
    setSaving(true);
    setMessage('');
    const r = await erpClassifyReceivable(String(classifyTarget.id), {
      financial_category_id: String(fd.get('financial_category_id') || ''),
      chart_account_id: String(fd.get('chart_account_id') || ''),
      cost_center_id: String(fd.get('cost_center_id') || ''),
    });
    setSaving(false);
    if (!r.ok) { setMessage(errorLabel(r.error)); return; }
    setClassifyTarget(null);
    setMessage('Plano de Contas, categoria e centro de custo da conta a receber atualizados.');
    await reload();
  }

  /** Busca multa e juros na data do recebimento e sugere o valor cheio. */
  async function loadLate(row: Row, day: string) {
    const call = ++lateCall.current;
    const remaining = Number(row.remaining || 0);
    setLate(null); setLateFee(0); setLateInterest(0); setSettleAmount(remaining);
    if (!day || !row.due_date || day <= text(row.due_date).slice(0, 10)) { setLateLoading(false); return; }
    setLateLoading(true);
    const r: Row = await erpReceivableLatePreview(String(row.id), day).catch(() => ({ ok: false, error: 'offline' }));
    if (call !== lateCall.current) return;
    setLateLoading(false);
    if (!r.ok) { if (r.error !== 'late_not_installed') setSettleError('Não foi possível calcular a multa e os juros. Feche e abra o recebimento para tentar de novo.'); return; }
    const fee = Number(r.late_fee || 0), interest = Number(r.late_interest || 0);
    setLate(r); setLateFee(fee); setLateInterest(interest); setSettleAmount(cents(remaining + fee + interest));
  }
  /** Mudar os encargos acompanha o valor quando ele era o total; valor parcial digitado fica como está. */
  function changeCharges(fee: number, interest: number) {
    if (Math.abs(settleAmount - settleTotal) < 0.005) setSettleAmount(cents(Number(selected?.remaining || 0) + fee + interest));
    setLateFee(fee); setLateInterest(interest);
  }
  function openSettlement(row: Row) {
    setSelected(row);
    setSettleDate(today());
    setSettleError('');
    void loadLate(row, today());
    setMethod(String(methods.find(m => String(m.code) === 'cash')?.code || methods[0]?.code || 'cash'));
    setNotes('');
  }
  async function settle() {
    if (!selected) return;
    setSettling(true); setMessage(''); setSettleError('');
    const r = await erpSettleReceivable(String(selected.id), {
      amount: settleAmount,
      late_fee: lateFee,
      late_interest: lateInterest,
      payment_method: method,
      destination_type: 'bank_account',
      bank_account_id: String(internalCash?.id || ''),
      cash_session_id: null,
      settled_at: `${settleDate}T12:00:00-03:00`,
      notes,
    });
    setSettling(false);
    if (!r.ok) { setSettleError(errorLabel(r.error)); return; }
    setSelected(null);
    setMessage(`${lateFee + lateInterest > 0 ? `Recebidos ${money(settleAmount)}, sendo ${money(lateFee)} de multa e ${money(lateInterest)} de juros. ` : ''}Recebimento registrado no Caixa Interno. O fechamento do caixa do PDV não foi alterado.`);
    await reload();
  }
  async function openDetail(row: Row) {
    setDetailLoading(String(row.id));
    const r = await erpReceivableDetail(String(row.id));
    setDetailLoading('');
    if (r.ok) setDetail(r); else setMessage(errorLabel(r.error));
  }
  async function reverse() {
    if (!reverseTarget || reverseReason.trim().length < 3) return;
    setReversing(true);
    const r = await erpReverseReceivable(String(reverseTarget.id), reverseReason.trim());
    setReversing(false);
    if (!r.ok) { setMessage(errorLabel(r.error)); return; }
    setReverseTarget(null);
    setMessage('Conta estornada e histórico financeiro preservado.');
    await reload();
  }

  return <div className="recv2 lk">
    {message && <div className="lk-note" role="status"><span>{message}</span><button type="button" onClick={() => setMessage('')} aria-label="Fechar aviso">×</button></div>}
    <KpiCards label="Resumo do resultado atual" items={[
      { label: 'Total a Receber', value: money(totals.amount), icon: 'coins', tone: 'blue' },
      { label: 'Recebido', value: money(totals.paid), icon: 'check', tone: 'green' },
      { label: 'Pendente', value: money(totals.due), hint: totals.late ? `${totals.late} título(s) vencido(s)` : undefined, icon: 'clock', tone: 'orange' },
      { label: 'Vencimentos Hoje', value: money(totals.today), icon: 'calendar', tone: 'purple' },
    ]}/>

    <section className="lk-bar" aria-label="Filtros da lista">
      <button type="button" className="lk-main" aria-expanded={filterOpen} aria-controls="recv2-filters" onClick={() => setFilterOpen(v => !v)}><KitIcon name="funnel"/>Filtros<KitIcon name="down" size={13}/></button>
      <div className="lk-period"><span>Período:</span><input type="date" aria-label="Vencimento de" value={filters.dueFrom || ''} onChange={e => apply({ dueFrom: e.target.value })}/><span>até</span><input type="date" aria-label="Vencimento até" min={filters.dueFrom || undefined} value={filters.dueTo || ''} onChange={e => apply({ dueTo: e.target.value })}/></div>
      <label className="lk-pick"><span>Situação:</span><select value={filters.status || ''} onChange={e => apply({ status: e.target.value })}><option value="">Todas</option><option value="open">Pendentes</option><option value="overdue">Vencidas</option><option value="paid">Quitadas</option><option value="cancelled">Estornadas</option></select></label>
      <label className="lk-find"><KitIcon name="loupe"/><input value={query} onChange={e => { setQuery(e.target.value); paging.setPage(1); }} placeholder="Pesquisar por cliente, descrição..." aria-label="Pesquisar por cliente, descrição ou número"/></label>
      <div className="lk-end"><button type="button" className="lk-plain" disabled={pending} onClick={() => load(filters)}><KitIcon name="refresh"/>{pending ? 'Atualizando...' : 'Atualizar'}</button><button type="button" className="lk-main" onClick={() => setCreateOpen(true)}><KitIcon name="plus"/>Nova Conta</button></div>
    </section>

    <section id="recv2-filters" className="lk-panel" hidden={!filterOpen}>
      <form onSubmit={e => { e.preventDefault(); load(); }}>
        <label>Tipo de documento<select value={filters.documentType || ''} onChange={e => set('documentType', e.target.value)}><option value="">Todos os documentos</option><option value="boleto">Boleto</option><option value="crediario">Crediário</option></select></label>
        <label>Cliente cadastrado<select value={filters.customerId || ''} onChange={e => set('customerId', e.target.value)}><option value="">Todos os clientes</option>{activeCustomers.map(c => <option key={String(c.id)} value={String(c.id)}>{String(c.name)}</option>)}</select></label>
        <label>Emissão de<input type="date" value={filters.issuedFrom || ''} onChange={e => set('issuedFrom', e.target.value)} /></label>
        <label>Emissão até<input type="date" min={filters.issuedFrom || undefined} value={filters.issuedTo || ''} onChange={e => set('issuedTo', e.target.value)} /></label>
        <label>Quitação de<input type="date" value={filters.paidFrom || ''} onChange={e => set('paidFrom', e.target.value)} /></label>
        <label>Quitação até<input type="date" min={filters.paidFrom || undefined} value={filters.paidTo || ''} onChange={e => set('paidTo', e.target.value)} /></label>
        <footer><button type="button" className="lk-plain" disabled={pending} onClick={clear}>Limpar filtros</button><button type="submit" className="lk-main" disabled={pending}>{pending ? 'Consultando...' : 'Aplicar filtros'}</button></footer>
      </form>
    </section>
    {filterError && <p className="lk-alert" role="alert">{filterError}</p>}
    {activeFilters.length > 0 && <div className="lk-applied" aria-label="Filtros aplicados">{activeFilters.map(item => <span key={item}>{item}</span>)}<button type="button" disabled={pending} onClick={clear}>Limpar todos</button></div>}

    <section className="lk-box" aria-busy={pending}>
      <div className="lk-scroll"><table className="lk-grid"><thead><tr>
        <th className="lk-c"><input type="checkbox" checked={pagePicked} onChange={togglePage} aria-label="Selecionar os títulos desta página"/></th>
        <th>Situação</th><th>Vencimento</th><th>Número</th><th>Detalhes</th><th className="lk-n lk-line">Valor</th><th className="lk-n">Recebido</th><th className="lk-n">A Receber</th><th className="lk-c lk-line">Ações</th>
      </tr></thead><tbody>
        {shown.length === 0 && <tr><td colSpan={9} className="lk-none"><b>Nenhum título encontrado</b>Ajuste os filtros ou limpe a consulta para ver a carteira.</td></tr>}
        {paging.visible.map(row => {
          const id = text(row.id);
          const s = text(row.status);
          const name = text(row.customer) || 'Cliente';
          const canReceive = !['paid', 'cancelled'].includes(s) && Number(row.remaining || 0) > 0;
          const more: RowMenuItem[] = [
            ...(canReceive ? [{ label: 'Receber', onSelect: () => openSettlement(row) }] : []),
            ...(s !== 'cancelled' ? [{ label: 'Estornar', danger: true, onSelect: () => { setReverseTarget(row); setReverseReason(''); } }] : []),
          ];
          return <tr key={id} className={picked.has(id) ? 'lk-picked' : undefined}>
            <td className="lk-c"><input type="checkbox" checked={picked.has(id)} onChange={() => toggle(id)} aria-label={`Selecionar título de ${name}`}/></td>
            <td><StatePill tone={statusTone(s)}>{statusLabel(s)}</StatePill></td>
            <td>{date(row.due_date)}{s === 'paid' && <small>quitado em {date(row.paid_at)}</small>}</td>
            <td><b>{titleNumber(row)}</b><b>{installmentOf(row)}</b></td>
            <td><b>{docLabel(row.document_type)}{row.has_nfce ? ' · NFC-e' : ''}</b><span>{name}</span><small>{text(row.description) || '—'}</small></td>
            <td className="lk-n lk-line">{money(row.amount)}</td><td className="lk-n">{money(row.paid_amount)}</td><td className="lk-n">{money(row.remaining)}</td>
            <td className="lk-c lk-line"><div className="lk-acts"><ActButton icon="eye" label={`Ver detalhes de ${name}`} disabled={detailLoading === id} onClick={() => void openDetail(row)}/><ActButton icon="pencil" label={`Classificar título de ${name}`} onClick={() => setClassifyTarget(row)}/><RowMenu items={more} label={`Mais ações do título de ${name}`}/></div></td>
          </tr>;
        })}
      </tbody></table></div>
      <TotalsBar count={shown.length} selected={pickedRows.length ? `${pickedRows.length} selecionado(s): ${money(pickedRows.reduce((sum, r) => sum + Number(r.remaining || 0), 0))} a receber` : undefined} totals={[
        { label: 'Total', value: money(totals.amount), tone: 'blue' }, { label: 'Recebido', value: money(totals.paid), tone: 'green' }, { label: 'A Receber', value: money(totals.due), tone: 'purple' },
      ]}/>
    </section>
    <Pager page={paging.page} pages={paging.pages} size={paging.size} onPage={paging.setPage} onSize={paging.setSize}/>

    {createOpen && <div className="recv2-backdrop" onMouseDown={e => { if (e.target === e.currentTarget && !saving) setCreateOpen(false); }}><section className="recv2-modal create"><header><div><span>NOVO LANÇAMENTO</span><h3>Conta a Receber</h3><p>Use exatamente os cadastros atuais de Categoria, Plano de Contas e Centro de Custo.</p></div><button type="button" onClick={() => setCreateOpen(false)}>×</button></header><form onSubmit={createReceivable}><div className="recv2-doc-switch"><button type="button" className={newDoc === 'boleto' ? 'active' : ''} onClick={() => setNewDoc('boleto')}><b>▤ Boleto</b><small>Elegível para Remessa / Retorno</small></button><button type="button" className={newDoc === 'crediario' ? 'active' : ''} onClick={() => setNewDoc('crediario')}><b>◫ Crediário</b><small>Exige Crédito em loja disponível</small></button></div><div className="recv2-form-grid"><label className="wide">Cliente<select required value={newCustomer} onChange={e => setNewCustomer(e.target.value)}><option value="">Selecione o cliente...</option>{activeCustomers.map(c => <option key={String(c.id)} value={String(c.id)}>{String(c.name)}{c.document ? ` · ${String(c.document)}` : ''}</option>)}</select></label>{newDoc === 'crediario' && <div className="recv2-credit-box wide"><span>Crédito em loja disponível</span><b>{money(selectedCustomer?.store_credit_balance)}</b><small>O lançamento só será gravado se houver saldo suficiente. A quitação recompõe este crédito.</small></div>}<label className="wide">Descrição<input name="description" required placeholder="Ex.: Mensalidade, serviço prestado, venda externa..." /></label><label>Referência / documento<input name="reference" placeholder="Ex.: OS 1254, contrato 18..." /></label><label>Valor<input name="amount" required type="number" min="0.01" step="0.01" placeholder="0,00" /></label><label>Data de emissão<input name="issued_at" type="date" defaultValue={today()} /></label><label>Vencimento<input name="due_date" required type="date" /></label><label>Parcela<input name="installment" type="number" min="1" defaultValue="1" /></label><label>Total de parcelas<input name="installments" type="number" min="1" defaultValue="1" /></label><label className="wide">Categoria financeira<select required name="financial_category_id" defaultValue={text(defaultCategory?.id)} onChange={e=>syncAccountFromCategory(e.currentTarget)}><option value="">Selecione...</option>{receivableCategories.map(c => <option key={text(c.id)} value={text(c.id)}>{text(c.code)} · {text(c.name)}</option>)}</select></label><label className="wide">Plano de Contas<select required name="chart_account_id" defaultValue={text(defaultAccount?.id)}><option value="">Selecione a conta analítica...</option>{postingAccounts.map(a=><option key={text(a.id)} value={text(a.id)}>{text(a.code)} · {text(a.name)}</option>)}</select></label><label className="wide">Centro de custo<select name="cost_center_id" defaultValue={text(defaultCenter?.id)}><option value="">Automático pela filial</option>{activeCenters.map(c => <option key={text(c.id)} value={text(c.id)}>{text(c.code)} · {text(c.name)}{text(c.branch) ? ` · ${text(c.branch)}` : ' · Corporativo'}</option>)}</select></label><label className="wide">Observação<textarea name="notes" rows={3} placeholder="Informações adicionais sobre a cobrança..." /></label></div><div className="recv2-cash-note"><b>Classificação financeira alinhada ao cadastro</b><span>A conta analítica é selecionável e a filial atual tem prioridade no Centro de Custo.</span></div><footer><button type="button" onClick={() => setCreateOpen(false)}>Cancelar</button><button className="recv2-primary" disabled={saving || !newCustomer || !defaultCategory || !defaultAccount}>{saving ? 'Salvando...' : 'Criar conta a receber'}</button></footer></form></section></div>}

    {classifyTarget && <div className="recv2-backdrop" onMouseDown={e => { if (e.target === e.currentTarget && !saving) setClassifyTarget(null); }}><section className="recv2-modal create"><header><div><span>CLASSIFICAÇÃO GERENCIAL</span><h3>{text(classifyTarget.customer) || 'Conta a receber'}</h3><p>{text(classifyTarget.description)} · {money(classifyTarget.amount)}</p></div><button type="button" onClick={() => setClassifyTarget(null)}>×</button></header><form onSubmit={classifyReceivable}><div className="recv2-form-grid"><label className="wide">Categoria financeira<select required name="financial_category_id" defaultValue={text(classifyTarget.financial_category_id) || text(defaultCategory?.id)} onChange={e=>syncAccountFromCategory(e.currentTarget)}><option value="">Selecione...</option>{receivableCategories.map(c => <option key={text(c.id)} value={text(c.id)}>{text(c.code)} · {text(c.name)}</option>)}</select></label><label className="wide">Plano de Contas<select required name="chart_account_id" defaultValue={text(classifyTarget.chart_account_id) || text(defaultAccount?.id)}><option value="">Selecione...</option>{postingAccounts.map(a=><option key={text(a.id)} value={text(a.id)}>{text(a.code)} · {text(a.name)}</option>)}</select></label><label className="wide">Centro de custo<select name="cost_center_id" defaultValue={text(classifyTarget.cost_center_id) || text(defaultCenter?.id)}><option value="">Automático pela filial</option>{activeCenters.map(c => <option key={text(c.id)} value={text(c.id)}>{text(c.code)} · {text(c.name)}{text(c.branch) ? ` · ${text(c.branch)}` : ' · Corporativo'}</option>)}</select></label></div><div className="recv2-cash-note"><b>Conta analítica escolhida explicitamente</b><span>A categoria sugere uma conta padrão, mas a seleção final vem do Plano de Contas cadastrado.</span></div><footer><button type="button" onClick={() => setClassifyTarget(null)}>Cancelar</button><button className="recv2-primary" disabled={saving}>{saving ? 'Salvando...' : 'Atualizar classificação'}</button></footer></form></section></div>}

    {selected && <div className="recv2-backdrop" onMouseDown={e => { if (e.target === e.currentTarget && !settling) setSelected(null); }}><section className="recv2-modal settle"><header><div><span>RECEBIMENTO</span><h3>{String(selected.customer || 'Cliente')}</h3><p>{String(selected.description || '')} · saldo {money(selected.remaining)}</p></div><button type="button" onClick={() => setSelected(null)}>×</button></header>{late && <div className="recv2-late"><p><b>{String(late.days_late)} dia(s) de atraso.</b> {late.late_fee_percent || late.late_interest_percent ? <>Regras desta venda: multa de {percent(late.late_fee_percent)}% e juros de {percent(late.late_interest_percent)}% ao mês{Number(late.late_grace_days) > 0 ? `, com ${String(late.late_grace_days)} dia(s) de carência` : ''}.{late.fee_already_charged === true && ' A multa já foi cobrada em um recebimento anterior.'}</> : 'Esta venda não tem multa nem juros definidos. Se quiser cobrar, informe os valores.'}</p><label>Multa (R$)<input type="number" min="0" step="0.01" value={lateFee} onChange={e => changeCharges(Math.max(Number(e.target.value), 0), lateInterest)} /></label><label>Juros (R$)<input type="number" min="0" step="0.01" value={lateInterest} onChange={e => changeCharges(lateFee, Math.max(Number(e.target.value), 0))} /></label><div><span>Total para quitar</span><b>{money(settleTotal)}</b></div>{lateFee + lateInterest > 0 && <button type="button" onClick={() => changeCharges(0, 0)}>Dispensar multa e juros</button>}</div>}<div className="recv2-form-grid"><label>Valor recebido<input type="number" min="0.01" max={settleTotal} step="0.01" value={settleAmount} onChange={e => setSettleAmount(Number(e.target.value))} /></label><label>Data<input type="date" value={settleDate} max={today()} onChange={e => { setSettleDate(e.target.value); setSettleError(''); void loadLate(selected, e.target.value); }} /></label><label>Forma<select value={method} onChange={e => setMethod(e.target.value)}>{methods.map(m => <option key={String(m.code)} value={String(m.code)}>{String(m.name || methodLabel(m.code))}</option>)}</select></label><div className="recv2-fixed-destination"><span>DESTINO</span><b>Caixa Interno</b><small>{String(internalCash?.name || 'Caixa Interno')} · fora do fechamento do PDV</small></div><label className="wide">Observação<input value={notes} onChange={e => setNotes(e.target.value)} placeholder="Comprovante, observação, referência..." /></label></div>{settleError && <p className="recv2-settle-error" role="alert">{settleError}</p>}<footer><button type="button" onClick={() => setSelected(null)}>Cancelar</button><button className="recv2-primary" disabled={settling || lateLoading || settleAmount <= lateFee + lateInterest || settleAmount > settleTotal + 0.001 || !settleDate} onClick={() => void settle()}>{settling ? 'Registrando...' : lateLoading ? 'Calculando...' : settleAmount + 0.001 >= settleTotal ? 'Quitar título' : 'Registrar parcial'}</button></footer></section></div>}

    {detail && <div className="recv2-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setDetail(null); }}><section className="recv2-modal detail"><header><div><span>DETALHES</span><h3>{String(detailTitle.customer || 'Cliente')}</h3><p>{docLabel(detailTitle.document_type)} · {String(detailTitle.description || '')}</p></div><button type="button" onClick={() => setDetail(null)}>×</button></header><div className="recv2-detail-kpis"><div><span>Valor</span><b>{money(detailTitle.amount)}</b></div><div><span>Saldo</span><b>{money(detailTitle.remaining)}</b></div><div><span>Vencimento</span><b>{date(detailTitle.due_date)}</b></div><div><span>Status</span><b>{statusLabel(detailTitle.status)}</b></div></div><div className="recv2-detail-info"><div><span>Emissão</span><b>{date(detailTitle.issued_at)}</b></div><div><span>Origem</span><b>{String(detailTitle.origin) === 'manual_receivable' ? 'Lançamento manual' : 'Venda a prazo'}</b></div><div><span>Referência</span><b>{String(detailTitle.reference || '—')}</b></div><div><span>Quitação</span><b>{dateTime(detailTitle.paid_at)}</b></div></div><section className="recv2-receipts"><h4>Histórico de recebimentos</h4>{detailReceipts.length === 0 ? <p>Nenhum recebimento registrado.</p> : detailReceipts.map((r, i) => <article key={String(r.id || i)}><div><b>{money(r.amount)}</b><span>{methodLabel(r.payment_method)} · {String(r.account || 'Caixa Interno')}</span></div><div><b>{String(r.status) === 'reversed' ? 'Estornado' : 'Recebido'}</b><span>{dateTime(String(r.status) === 'reversed' ? r.reversed_at : r.settled_at)}</span></div></article>)}</section></section></div>}

    {reverseTarget && <div className="recv2-backdrop" onMouseDown={e => { if (e.target === e.currentTarget && !reversing) setReverseTarget(null); }}><section className="recv2-modal reverse"><header><div><span>ESTORNO</span><h3>Estornar conta a receber?</h3><p>{String(reverseTarget.customer || '')} · {money(reverseTarget.amount)}</p></div><button type="button" onClick={() => setReverseTarget(null)}>×</button></header><p className="recv2-warning">O histórico será preservado. Se for Crediário sujeito ao Crédito em loja, o limite remanescente será liberado novamente.</p><label>Motivo do estorno<textarea autoFocus rows={3} value={reverseReason} onChange={e => setReverseReason(e.target.value)} placeholder="Informe o motivo..." /></label><footer><button type="button" onClick={() => setReverseTarget(null)}>Voltar</button><button className="recv2-danger" disabled={reversing || reverseReason.trim().length < 3} onClick={() => void reverse()}>{reversing ? 'Estornando...' : 'Confirmar estorno'}</button></footer></section></div>}
  </div>;
}
