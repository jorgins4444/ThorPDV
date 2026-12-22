'use client';

import { useCallback, useEffect, useState } from 'react';
import { erpCashManagementClose, erpUserCashClose } from './actions';
import { cashConferenceClose, cashConferenceGet } from './cash-conference-actions';
import { conferencePayload, differenceOf, isCounted, isRequired, parseAmount, summarize, type ConferenceRow, type Typed } from '@/lib/cash-conference';
import styles from './cash-conference.module.css';

type Row = Record<string, unknown>;
type View = { session: Row; rows: ConferenceRow[]; drawer: Row | null; legacy: boolean };
const money = (v: unknown) => Number(v ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const plain = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const signed = (v: number) => `${v > 0 ? '+ ' : v < 0 ? '- ' : ''}${money(Math.abs(v))}`;
const DRAWER: [string, string, number][] = [['opening', 'Fundo inicial', 1], ['sales', 'Vendas em dinheiro', 1], ['supply', 'Suprimentos', 1], ['receivable', 'Recebimentos', 1], ['withdrawal', 'Sangrias', -1], ['expense', 'Despesas', -1], ['refund', 'Devoluções', -1]];
const ERRORS: Record<string, string> = {
  invalid_session: 'Sua sessão terminou. Entre novamente.',
  cash_not_open: 'Este caixa não está mais aberto.',
  user_cash_not_open: 'Este caixa não está mais aberto.',
  invalid_cash_count: 'Confira os valores contados.',
};

/**
 * Fechamento com conferência por forma de pagamento.
 * `cashId` vazio fecha o caixa do próprio operador. `cash` é o que a tela já sabe do caixa, usado se a migração faltar.
 */
export function CashConference({ cashId = '', cash, onClose, onClosed }: { cashId?: string; cash: Row; onClose: () => void; onClosed: (message: string) => void }) {
  const [view, setView] = useState<View | null>(null);
  const [typed, setTyped] = useState<Typed>({});
  const [notes, setNotes] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const fallback = Number(cash.expected_cash ?? 0);

  const load = useCallback(async () => {
    const r = await cashConferenceGet(cashId).catch(() => null);
    if (r?.ok) {
      const rows = ((r.payments as Row[]) ?? []).map(p => ({ method: String(p.method), name: String(p.name), expected: Number(p.expected ?? 0), count: Number(p.count ?? 0) }));
      setView({ session: r.session as Row, rows, drawer: r.drawer as Row, legacy: false });
    } else if (r?.error === 'migration_missing') {
      setView({ session: {}, rows: [{ method: 'cash', name: 'Dinheiro', expected: fallback, count: 0 }], drawer: null, legacy: true });
    } else setMessage(r ? ERRORS[String(r.error)] ?? 'Não foi possível carregar o caixa.' : 'Sem conexão. Feche esta janela e tente de novo.');
    return Boolean(r?.ok);
  }, [cashId, fallback]);

  useEffect(() => { const t = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(t); }, [load]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const rows = view?.rows ?? [];
  const sum = summarize(rows, typed);
  const session = { ...cash, ...view?.session };
  const set = (method: string, value: string) => { setMessage(''); setTyped(t => ({ ...t, [method]: value })); };

  async function close() {
    if (!view || busy) return;
    if (sum.invalid.length) { setMessage(`Valor inválido em ${sum.invalid.map(r => r.name).join(', ')}.`); return; }
    if (sum.missing.length) { setMessage(`Informe o valor contado em ${sum.missing.map(r => r.name).join(', ')}.`); return; }
    setBusy(true); setMessage('');
    const cashCounted = parseAmount(typed.cash ?? '') ?? 0;
    const note = notes.trim();
    const r: Row | null = await (view.legacy
      ? cashId ? erpCashManagementClose(cashId, cashCounted, note) : erpUserCashClose(cashCounted, note)
      : cashConferenceClose(cashId, conferencePayload(rows, typed), note)).catch(() => null);
    setBusy(false);
    if (r?.ok) {
      const off = rows.filter(isCounted).filter(x => Math.abs(differenceOf(x, typed[x.method]) ?? 0) > 0.004);
      onClosed(off.length ? `Caixa fechado com diferença: ${off.map(x => `${x.name} ${signed(differenceOf(x, typed[x.method]) ?? 0)}`).join(' · ')}.` : view.legacy ? 'Caixa fechado. O dinheiro confere.' : 'Caixa fechado. Todas as formas conferem.');
      return;
    }
    if (r?.error === 'cash_changed') {
      await load();
      setMessage(`Entrou movimento em ${String(r.name ?? 'uma forma')} enquanto você conferia. Os valores do sistema foram atualizados: confira de novo.`);
    } else if (r?.error === 'cash_count_required') {
      await load();
      setMessage(`Informe o valor contado em ${String(r.name ?? 'Dinheiro')}.`);
    } else setMessage(r ? ERRORS[String(r.error)] ?? 'Não foi possível fechar o caixa. Tente de novo.' : 'Sem resposta do servidor. Atualize a tela para ver se o caixa foi fechado antes de tentar de novo.');
  }

  return <div className={styles.veil} data-thor-feedback-ui="true" role="presentation">
    <section className={styles.box} role="dialog" aria-modal="true" aria-label="Fechar caixa">
      <header className={styles.top}><div><h3>Fechar caixa</h3><p>{[session.pos, session.branch, session.operator].filter(Boolean).map(String).join(' · ')}{session.opened_at ? ` · aberto em ${new Date(String(session.opened_at)).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}` : ''}</p></div><button type="button" className={styles.quit} onClick={onClose} disabled={busy} aria-label="Cancelar fechamento">×</button></header>
      <div className={styles.body}>
        {!view && !message && <p className={styles.hint}>Carregando os valores do caixa...</p>}
        {view && <>
          <p className={styles.hint}>{view.legacy ? 'O banco ainda não tem a conferência por forma de pagamento, então só o dinheiro é conferido. Aplique a migração 20261227100000_cash_payment_conference.sql.' : 'Conte cada forma e digite o valor. Use “Confere” quando bater com o sistema.'}</p>
          <div className={styles.rows}>
            <div className={styles.head} aria-hidden="true"><span>Forma</span><span>Sistema</span><span>Contado</span><span>Diferença</span></div>
            {rows.map((r, i) => {
              const diff = differenceOf(r, typed[r.method]);
              return <div key={r.method} className={styles.line}>
                <span className={styles.name}><b>{r.name}</b><small>{r.method === 'cash' ? 'Tudo que está na gaveta' : r.method === 'term_sale' ? 'Vai para Contas a Receber' : r.count ? `${r.count} ${r.count === 1 ? 'lançamento' : 'lançamentos'}` : 'Sem movimento'}</small></span>
                <span className={styles.system}><i>Sistema</i>{money(r.expected)}</span>
                {isCounted(r) ? <>
                  <span className={styles.count}><input inputMode="decimal" value={typed[r.method] ?? ''} autoFocus={i === 0} onChange={e => set(r.method, e.target.value.replace(/[^\d,.]/g, ''))} placeholder={isRequired(r) ? 'Digite o valor' : '0,00'} aria-label={`Valor contado em ${r.name}`} aria-required={isRequired(r)} /><button type="button" onClick={() => set(r.method, plain(r.expected))} aria-label={`${r.name} confere com o sistema`}>Confere</button></span>
                  <span className={`${styles.diff} ${diff === null ? styles.none : Math.abs(diff) > 0.004 ? styles.off : styles.even}`}>{diff === null ? '—' : Math.abs(diff) > 0.004 ? signed(diff) : 'Confere'}</span>
                </> : <span className={styles.info}>Não se conta no caixa</span>}
              </div>;
            })}
            <div className={styles.sum}><b>Total</b><span className={styles.system}><i>Sistema</i>{money(sum.expected)}</span><span className={styles.system}><i>Contado</i>{money(sum.counted)}</span><span className={`${styles.diff} ${sum.missing.length ? '' : Math.abs(sum.difference) > 0.004 ? styles.off : styles.even}`}>{sum.missing.length ? '—' : Math.abs(sum.difference) > 0.004 ? signed(sum.difference) : 'Confere'}</span></div>
          </div>
          {view.drawer && <details className={styles.how}><summary>Como o sistema chegou ao dinheiro da gaveta</summary><dl>{DRAWER.filter(([k]) => k === 'opening' || k === 'sales' || Number(view.drawer?.[k] ?? 0) !== 0).map(([k, label, sign]) => <div key={k}><dt>{label}</dt><dd>{sign < 0 ? '- ' : ''}{money(view.drawer?.[k])}</dd></div>)}</dl></details>}
          <label className={styles.note}>Observação (opcional)<textarea rows={2} value={notes} maxLength={500} onChange={e => setNotes(e.target.value)} placeholder="Ex.: faltou troco, comprovante perdido" /></label>
        </>}
        {message && <p className={styles.warn} role="alert">{message}</p>}
      </div>
      <footer className={styles.foot}><button type="button" className={styles.ghost} onClick={onClose} disabled={busy}>Cancelar</button><button type="button" className={styles.go} onClick={() => void close()} disabled={busy || !view}>{busy ? 'Fechando...' : 'Fechar caixa'}</button></footer>
    </section>
  </div>;
}
