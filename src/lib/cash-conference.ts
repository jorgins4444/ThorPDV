/** Regras da conferência de caixa por forma de pagamento. */
export type ConferenceRow = { method: string; name: string; expected: number; count: number };
export type Typed = Record<string, string>;

const cents = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

/** "1.234,56", "1234,56", "1234.56" e "1.234" (milhar). Vazio ou inválido volta null. */
export function parseAmount(raw: string): number | null {
  const t = raw.trim();
  if (!t) return null;
  const plain = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '') : t;
  if (!/^\d+(\.\d*)?$|^\.\d+$/.test(plain)) return null;
  return cents(Number(plain));
}

/** Venda a prazo vai para Contas a Receber: aparece, mas não se conta. */
export const isCounted = (r: ConferenceRow) => r.method !== 'term_sale';
export const isRequired = (r: ConferenceRow) => isCounted(r) && (r.method === 'cash' || r.expected !== 0);

export function differenceOf(r: ConferenceRow, raw: string | undefined): number | null {
  const v = parseAmount(raw ?? '');
  return v === null ? null : cents(v - r.expected);
}

export function summarize(rows: ConferenceRow[], typed: Typed) {
  const counted = rows.filter(isCounted);
  const invalid = counted.filter(r => (typed[r.method] ?? '').trim() && parseAmount(typed[r.method]) === null);
  const missing = counted.filter(r => isRequired(r) && !(typed[r.method] ?? '').trim());
  const sum = (pick: (r: ConferenceRow) => number) => cents(counted.reduce((a, r) => a + pick(r), 0));
  const expected = sum(r => r.expected);
  const total = sum(r => parseAmount(typed[r.method] ?? '') ?? 0);
  return { invalid, missing, expected, counted: total, difference: cents(total - expected) };
}

export const conferencePayload = (rows: ConferenceRow[], typed: Typed) => rows.filter(isCounted).flatMap(r => {
  const counted = parseAmount(typed[r.method] ?? '');
  return counted === null ? [] : [{ method: r.method, counted, expected: r.expected }];
});
