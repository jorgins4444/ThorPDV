'use client';

import { useState } from 'react';
import { PaymentGlyph } from '../dashboard/[...slug]/sale-icons';
import type { SaleCustomer } from '../dashboard/[...slug]/sale-customer';
import { cardInterest } from '@/lib/payment-fees';
import { methodBlocked, money, num, round2, type TotemPayment } from '@/lib/totem/rules';
import { NumberPad, padDigits, padNumber, padText } from './number-pad';
import type { TotemOptions } from './use-totem';
import styles from './totem.module.css';

type Row = Record<string, unknown>;
const str = (v: unknown) => String(v ?? '');
export type CheckoutResult = { payments: TotemPayment[]; term: { payment_term_id: string; installments: number; label: string } | null; change: number };

export function Checkout({ total, options, online, selfOrder, suggested, plan, customer, saving, error, onClose, onCustomer, onConfirm }: {
  total: number; options: TotemOptions; online: boolean; selfOrder: boolean; suggested?: string; /** Divisão que o cliente pediu no totem. */ plan?: { method: string; amount: number }[]; customer: SaleCustomer | null; saving: boolean; error: string;
  onClose: () => void; onCustomer: () => void; onConfirm: (r: CheckoutResult) => void;
}) {
  const methods = options.payment_methods.filter(m => m.active !== false && str(m.code) !== 'term_sale');
  const terms = selfOrder ? [] : options.payment_terms.filter(t => t.active !== false);
  const brands = options.card_brands.filter(b => b.active !== false);
  const acquirers = options.card_acquirers.filter(a => a.active !== false);
  const plans = options.credit_installments.filter(i => i.active !== false).map(i => num(i.installments)).sort((a, b) => a - b);
  const blocked = (code: string) => methodBlocked(code, { online, selfOrder });
  const first = methods.find(m => str(m.code) === suggested && !blocked(str(m.code))) ?? methods.find(m => !blocked(str(m.code)));
  const mainAcquirer = str((acquirers.find(a => a.preferred) ?? acquirers[0])?.cnpj);
  const acquirerOf = (code: string) => str(brands.find(b => str(b.code) === code)?.acquirer_cnpj) || mainAcquirer;

  const [method, setMethod] = useState(str(first?.code));
  const [digits, setDigits] = useState(padDigits('money', plan?.length ? Math.min(plan[0].amount, total) : total));
  const [padKey, setPadKey] = useState(0);
  const [payments, setPayments] = useState<TotemPayment[]>([]);
  const [brand, setBrand] = useState(str(brands[0]?.code));
  const [acquirer, setAcquirer] = useState(acquirerOf(str(brands[0]?.code)));
  const [installments, setInstallments] = useState(plans[0] ?? 1);
  const [change, setChange] = useState(0);
  const [termId, setTermId] = useState('');
  const [termCount, setTermCount] = useState(1);
  const [note, setNote] = useState('');

  const remaining = round2(Math.max(total - payments.reduce((s, p) => s + p.amount, 0), 0));
  const value = padNumber('money', digits);
  const isCard = method === 'debit_card' || method === 'credit_card';
  const interestOn = (amount: number) => options.card_interest_to_customer && method === 'credit_card'
    ? cardInterest(amount, options.credit_installments.find(i => num(i.installments) === installments)?.interest_percent) : 0;
  const draftInterest = interestOn(Math.min(value, remaining));
  const term = terms.find(t => str(t.id) === termId);
  const preview = method === 'cash' && !term ? round2(Math.max(value - remaining, 0)) : 0;
  const name = (code: string) => str(methods.find(m => str(m.code) === code)?.name) || code;
  const suggest = (left: number) => { setDigits(padDigits('money', left)); setPadKey(k => k + 1); };

  function pick(code: string) { setMethod(code); setTermId(''); setNote(''); suggest(remaining); }
  function pickTerm(t: Row) { setTermId(str(t.id)); setTermCount(Math.max(num(t.installments), 1)); setNote(''); }
  function add() {
    setNote('');
    if (!method || blocked(method)) return setNote(blocked(method) || 'Escolha a forma de pagamento.');
    if (value <= 0) return setNote('Informe o valor.');
    if (method !== 'cash' && value > remaining + 0.009) return setNote(`Em ${name(method)} o valor não pode passar de ${money(remaining)}. Troco só no dinheiro.`);
    if (method === 'store_credit' && !customer?.id) return setNote('Crédito da loja exige um cliente cadastrado.');
    if (isCard && !brand) return setNote('Escolha a bandeira do cartão.');
    if (isCard && !acquirer) return setNote('Escolha a credenciadora do cartão.');
    if (method === 'credit_card' && !plans.includes(installments)) return setNote('Escolha as parcelas do cartão.');
    const amount = round2(Math.min(value, remaining));
    const interest = interestOn(amount);
    setPayments(list => [...list, { method, label: name(method), amount, ...(interest > 0 ? { interest } : {}), ...(isCard ? { brand, acquirer, installments: method === 'credit_card' ? installments : 1 } : {}) }]);
    if (method === 'cash') setChange(preview);
    const left = round2(remaining - amount);
    // Segue a divisão que o cliente pediu enquanto o operador não sair dela.
    const step = payments.length; const next = method === plan?.[step]?.method ? plan[step + 1] : undefined;
    if (next && left > 0 && methods.some(m => str(m.code) === next.method)) { setMethod(next.method); suggest(step + 2 < plan!.length ? Math.min(next.amount, left) : left); return; }
    suggest(left);
  }
  function remove(index: number) {
    const gone = payments[index];
    setPayments(list => list.filter((_, i) => i !== index));
    if (gone.method === 'cash') setChange(0);
    suggest(round2(remaining + gone.amount));
  }
  const paid = remaining <= 0.009 && payments.length > 0;
  const canConfirm = !saving && (paid || (!!term && !!customer?.id && online));
  function confirm() {
    if (!canConfirm) return;
    onConfirm({ payments, change, term: !paid && term ? { payment_term_id: termId, installments: termCount, label: `${str(term.name)} (${termCount}x)` } : null });
  }

  return <div className={styles.cover} role="dialog" aria-modal="true" aria-label="Pagamento">
    <header className={styles.coverHead}><button type="button" className={styles.back} onClick={onClose} disabled={saving}>← Voltar</button><h2>Pagamento</h2><strong>{money(total)}</strong></header>
    <div className={styles.payGrid}>
      <section className={styles.payWays}>
        <h3>Forma de pagamento</h3>
        {plan && plan.length > 1 && <p className={styles.hint}>O cliente pediu: <b>{plan.map(p => `${name(p.method)} ${money(p.amount)}`).join(' + ')}</b></p>}
        <div className={styles.ways}>
          {methods.map(m => { const code = str(m.code); const why = blocked(code); return <button key={code} type="button" className={!term && method === code ? styles.on : ''} disabled={!!why || paid || saving} title={why || undefined} onClick={() => pick(code)}>
            <PaymentGlyph code={code} /><span>{str(m.name)}{why && <small>{why}</small>}</span></button>; })}
          {terms.map(t => <button key={str(t.id)} type="button" className={termId === str(t.id) ? styles.on : ''} disabled={!online || paid || saving} onClick={() => pickTerm(t)}>
            <PaymentGlyph code={str(t.method) === 'boleto' ? 'boleto' : 'crediario'} /><span>{str(t.name)}<small>{online ? 'A prazo' : 'Precisa de internet.'}</small></span></button>)}
        </div>
        {isCard && !term && !paid && <div className={styles.cardOpts}>
          <label>Bandeira<select value={brand} onChange={e => { setBrand(e.target.value); setAcquirer(acquirerOf(e.target.value)); }}><option value="">Escolha</option>{brands.map(b => <option key={str(b.code)} value={str(b.code)}>{str(b.name)}</option>)}</select></label>
          <label>Credenciadora<select value={acquirer} onChange={e => setAcquirer(e.target.value)}><option value="">Escolha</option>{acquirers.map(a => <option key={str(a.cnpj)} value={str(a.cnpj)}>{str(a.name)}</option>)}</select></label>
          {method === 'credit_card' && <label>Parcelas<select value={installments} onChange={e => setInstallments(num(e.target.value))}>{plans.map(n => <option key={n} value={n}>{n}x</option>)}</select></label>}
        </div>}
        {draftInterest > 0 && !term && !paid && <p className={styles.hint}>Passe <b>{money(round2(Math.min(value, remaining) + draftInterest))}</b> na maquininha em {installments}x (juros de {money(draftInterest)}).</p>}
        {(isCard || method === 'pix') && !term && !paid && <p className={styles.hint}>Confirme o pagamento {isCard ? 'na maquininha' : 'do PIX na conta da loja'} antes de adicionar.</p>}
        {term && !paid && <div className={styles.cardOpts}>
          <label>Parcelas<select value={termCount} onChange={e => setTermCount(num(e.target.value))}>{Array.from({ length: Math.max(num(term.installments), 1) }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}x</option>)}</select></label>
          <p className={styles.hint}>{customer?.id ? <>{money(remaining)} no nome de <b>{customer.name}</b>, em Contas a Receber.{num(term.interest_percent) > 0 && ` Acréscimo do plano: ${num(term.interest_percent)}%.`}</> : 'Venda a prazo exige um cliente cadastrado.'}</p>
          {!customer?.id && <button type="button" className={styles.soft} onClick={onCustomer}>Escolher cliente</button>}
        </div>}
      </section>
      <section className={styles.payPad}>
        {!term && !paid ? <>
          <div className={styles.shown}><small>{method === 'cash' ? 'Valor recebido' : 'Valor'}</small><b>R$ {padText('money', digits)}</b>{preview > 0 && <em>Troco {money(preview)}</em>}</div>
          <NumberPad key={padKey} fresh mode="money" digits={digits} onChange={setDigits} onEnter={add} />
          <button type="button" className={styles.soft} onClick={add} disabled={saving}>Adicionar pagamento</button>
        </> : paid && <div className={styles.paidBox}><b>Valor coberto</b>{change > 0 && <span>Troco <strong>{money(change)}</strong></span>}</div>}
        {payments.length > 0 && <ul className={styles.paidList}>{payments.map((p, i) => <li key={i}><span>{p.label}{p.installments && p.installments > 1 ? ` ${p.installments}x` : ''}{p.interest ? ` + ${money(p.interest)} de juros` : ''}</span><b>{money(p.amount)}</b><button type="button" onClick={() => remove(i)} disabled={saving} aria-label={`Remover ${p.label}`}>×</button></li>)}</ul>}
        {remaining > 0.009 && payments.length > 0 && <p className={styles.left}>Falta <b>{money(remaining)}</b></p>}
        {(note || error) && <p className={styles.bad} role="alert">{note || error}</p>}
        <button type="button" className={styles.go} onClick={confirm} disabled={!canConfirm}>{saving ? 'Gravando...' : 'Concluir venda'}</button>
      </section>
    </div>
  </div>;
}
