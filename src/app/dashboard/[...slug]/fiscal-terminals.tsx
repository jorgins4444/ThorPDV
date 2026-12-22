'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { fiscalTerminalSeriesSet, fiscalTerminals } from './fiscal-config-actions';
import { FiscalConfigurationWorkspace } from './fiscal-configuration-workspace';
import { KitIcon, plain, StatePill, TotalsBar } from './list-kit';

type Row = Record<string, unknown>;
type Terminal = { id: string; name: string; code: string | null; active: boolean; branch_id: string; branch: string; series_id: string | null; kiosk: boolean; kiosk_fiscal: boolean };
type Series = { id: string; series: number; label: string | null; branch_id: string; active: boolean };

const ERRORS: Record<string, string> = {
  invalid_session: 'Sua sessão terminou. Entre novamente.',
  cash_register_not_found: 'Este caixa não existe mais. Atualize a tela.',
  cash_register_inactive: 'Este caixa está inativo. Ative em Caixas e PDVs.',
  nfce_series_not_found: 'Esta série não está mais disponível. Atualize a tela.',
  fiscal_series_already_in_use: 'Esta série já está em outro caixa. Cada caixa precisa de uma série só dele.',
};
const explain = (code: unknown) => ERRORS[String(code)] ?? 'Não foi possível concluir. Tente de novo.';

/** Os mesmos terminais de Configurações > Caixas e PDVs. Aqui só se escolhe a série de NFC-e de cada um. */
export function FiscalTerminals({ settings }: { settings: Row }) {
  const [rows, setRows] = useState<Terminal[] | null>(null);
  const [series, setSeries] = useState<Series[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [old, setOld] = useState(false);
  const [busy, setBusy] = useState('');
  const [search, setSearch] = useState('');
  const [note, setNote] = useState('');
  const [bad, setBad] = useState(false);
  const fail = (code: unknown) => { setBad(true); setNote(explain(code)); };

  const load = useCallback(async () => {
    const r = await fiscalTerminals().catch(() => null);
    if (r?.ok) { setRows(r.terminals as Terminal[]); setSeries(r.series as Series[]); setDrafts({}); }
    else if (/could not find the function/i.test(String(r?.error))) setOld(true);
    else { setRows(current => current ?? []); setBad(true); setNote(explain(r?.error)); }
  }, []);
  useEffect(() => { const start = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(start); }, [load]);

  async function save(t: Terminal, next: string) {
    if (!next && t.kiosk_fiscal && !window.confirm(`${t.name} vende com NFC-e. Sem a série, ele para de vender. Tirar mesmo assim?`)) return;
    setBusy(t.id); setNote(''); setBad(false);
    const r = await fiscalTerminalSeriesSet(t.id, next || null).catch(() => null);
    setBusy('');
    if (!r?.ok) { fail(r?.error); return; }
    setNote(next ? `${t.name} agora emite NFC-e pela série ${String(r.series)}.` : `${t.name} ficou sem série.`);
    await load();
  }

  // Banco sem a migração: segue a tela anterior, que lista só a filial do usuário.
  if (old) return <><p className="lk-alert" role="status">Para listar os caixas de todas as filiais, aplique no banco a migração 20261231130000_self_service_fiscal.sql.</p><FiscalConfigurationWorkspace initialSettings={settings} /></>;

  const label = (s: Series) => `Série ${String(s.series).padStart(3, '0')}${s.label ? ` · ${s.label}` : ''}`;
  const owner = new Map((rows ?? []).filter(t => t.series_id).map(t => [t.series_id as string, t]));
  const found = (rows ?? []).filter(t => plain(`${t.name} ${t.code ?? ''} ${t.branch}`).includes(plain(search)));
  // Depois que um caixa da filial tem série própria, o emissor recusa os que não têm.
  const uneven = [...new Set((rows ?? []).filter(t => t.series_id).map(t => t.branch))].filter(b => (rows ?? []).some(t => t.branch === b && t.active && !t.series_id && !t.kiosk));
  return <>
    {note && <div className={bad ? 'lk-alert' : 'lk-note'} role={bad ? 'alert' : 'status'}><span>{note}</span><button type="button" onClick={() => setNote('')} aria-label="Fechar aviso">×</button></div>}
    {uneven.length > 0 && <p className="lk-alert">Em {uneven.join(', ')} há caixa ativo sem série. Quando um caixa da filial tem série própria, os outros também precisam de uma para emitir NFC-e.</p>}
    <section className="lk-bar" aria-label="Filtros da lista">
      <form onSubmit={e => e.preventDefault()} className="lk-find"><KitIcon name="loupe" /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Pesquisar caixa, código ou filial" aria-label="Pesquisar caixa" /></form>
      <div className="lk-end"><button type="button" className="lk-plain" onClick={() => void load()}><KitIcon name="refresh" />Atualizar</button><Link className="lk-plain" href="/dashboard/fiscal/series" prefetch={false}><KitIcon name="tag" />Séries fiscais</Link><Link className="lk-main" href="/dashboard/administrativo/pdvs" prefetch={false}><KitIcon name="pencil" />Cadastrar caixas</Link></div>
    </section>
    <section className="lk-box">
      <div className="lk-scroll"><table className="lk-grid"><thead><tr><th>Caixa / PDV</th><th>Código</th><th>Filial</th><th>Série de NFC-e</th><th>Situação</th><th className="lk-c lk-line">Ações</th></tr></thead><tbody>
        {rows === null && <tr><td colSpan={6} className="lk-none">Carregando...</td></tr>}
        {rows !== null && found.length === 0 && <tr><td colSpan={6} className="lk-none"><b>Nenhum caixa encontrado</b>{rows.length ? 'Ajuste a pesquisa.' : 'Cadastre em Configurações > Caixas e PDVs.'}</td></tr>}
        {found.map(t => {
          const current = t.series_id ?? ''; const draft = drafts[t.id] ?? current;
          const options = series.filter(s => s.branch_id === t.branch_id && (s.active || s.id === current));
          return <tr key={t.id}><td><b>{t.name}</b>{t.kiosk && <small> Autoatendimento</small>}</td><td>{t.code || '—'}</td><td>{t.branch}</td>
            <td><select value={draft} disabled={busy === t.id || (!t.active && !current)} onChange={e => setDrafts(d => ({ ...d, [t.id]: e.target.value }))} aria-label={`Série de ${t.name}`}>
              <option value="">{options.length ? 'Sem série' : 'Filial sem série de NFC-e'}</option>
              {options.map(s => { const other = owner.get(s.id); const taken = other && other.id !== t.id; return <option key={s.id} value={s.id} disabled={Boolean(taken)}>{label(s)}{taken ? ` (em ${other.name})` : ''}</option>; })}
            </select></td>
            <td>{!t.active ? <StatePill tone="off">Caixa inativo</StatePill> : current ? <StatePill tone="ok">Com série</StatePill> : t.kiosk_fiscal ? <StatePill tone="bad">Totem parado</StatePill> : <StatePill tone="warn">Sem série</StatePill>}</td>
            <td className="lk-c lk-line"><button type="button" className="lk-main" disabled={busy === t.id || draft === current} onClick={() => void save(t, draft)}>{busy === t.id ? 'Salvando...' : 'Salvar'}</button></td></tr>;
        })}
      </tbody></table></div>
      <TotalsBar count={found.length} noun="caixas" totals={[]} />
    </section>
  </>;
}
