/**
 * Formatação padrão do Thor Gestão (pt-BR).
 *
 * Use estas funções em vez de recriar `money`, `dt`, `num` em cada tela.
 * Todas aceitam `unknown` porque os dados chegam das RPCs como JSON solto.
 */

const EMPTY = '—';

const currencyFormatter = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/** Converte para número finito; texto vazio, nulo ou inválido vira 0. */
export function toNumber(value: unknown): number {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return 0;
    // Aceita "1.234,56" (pt-BR) além de "1234.56".
    const normalized = /,\d{1,}$/.test(trimmed) ? trimmed.replace(/\./g, '').replace(',', '.') : trimmed;
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** R$ 1.234,56 */
export function formatMoney(value: unknown): string {
  return currencyFormatter.format(toNumber(value));
}

/** 1.234,5 — até `maxDecimals` casas (padrão 2). */
export function formatNumber(value: unknown, maxDecimals = 2): string {
  return toNumber(value).toLocaleString('pt-BR', { maximumFractionDigits: maxDecimals });
}

/** Quantidade de estoque: até 3 casas decimais. */
export function formatQuantity(value: unknown): string {
  return formatNumber(value, 3);
}

/** 12,5% — recebe o valor já em pontos percentuais (12.5, não 0.125). */
export function formatPercent(value: unknown, maxDecimals = 2): string {
  return `${formatNumber(value, maxDecimals)}%`;
}

function toDate(value: unknown): Date | null {
  if (value == null || value === '') return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const raw = String(value);
  // "2026-12-21" sem hora: monta a data no fuso local para não voltar um dia.
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  const date = dateOnly ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3])) : new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** 21/12/2026 — vazio ou inválido vira "—". */
export function formatDate(value: unknown): string {
  const date = toDate(value);
  return date ? date.toLocaleDateString('pt-BR') : EMPTY;
}

/** 21/12/2026, 14:30:00 — vazio ou inválido vira "—". */
export function formatDateTime(value: unknown): string {
  const date = toDate(value);
  return date ? date.toLocaleString('pt-BR') : EMPTY;
}

/** Só os dígitos de um texto. */
export function onlyDigits(value: unknown): string {
  return value == null ? '' : String(value).replace(/\D/g, '');
}

/** 000.000.000-00 ou 00.000.000/0000-00; outro tamanho volta como veio. */
export function formatCpfCnpj(value: unknown): string {
  const digits = onlyDigits(value);
  if (digits.length === 11) return digits.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
  if (digits.length === 14) return digits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
  return value == null ? '' : String(value);
}

/** Texto para exibir; vazio vira "—". */
export function formatText(value: unknown, fallback = EMPTY): string {
  if (value == null) return fallback;
  const text = String(value).trim();
  return text ? text : fallback;
}
