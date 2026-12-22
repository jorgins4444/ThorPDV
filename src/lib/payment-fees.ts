/** Juros do cartão e encargos por atraso. As mesmas contas da migração 20261228100000. */
const cents = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
const positive = (v: unknown) => { const n = Number(v ?? 0); return Number.isFinite(n) && n > 0 ? n : 0; };

/** Juros somados ao valor passado na maquininha, para a parcela escolhida. */
export const cardInterest = (amount: number, percent: unknown) => cents(positive(amount) * positive(percent) / 100);

export type LateRules = { feePercent: number; interestPercent: number; graceDays: number };

/** Multa uma vez; juros ao mês divididos por 30, por dia de atraso. Dentro da carência, nada é cobrado. */
export function lateCharges(amount: number, rules: LateRules, daysLate: number) {
  if (daysLate <= rules.graceDays || daysLate <= 0) return { fee: 0, interest: 0 };
  return { fee: cents(positive(amount) * positive(rules.feePercent) / 100), interest: cents(positive(amount) * positive(rules.interestPercent) / 100 / 30 * daysLate) };
}
