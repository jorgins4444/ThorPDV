/** Comprovante do totem para impressora térmica de 80 mm: 44 letras por linha. Sem tela e sem rede. */
export const COLUMNS = 44;

export type SplitPayment = { method: string; amount: number };
export type Ticket = {
  title: string; /** Número da venda; no banco antigo, o do pedido a pagar no caixa. */ number: number; /** Venda finalizada no totem. */ sale?: boolean; date: string; kiosk?: string; customer?: string; /** Já formatado. */ document?: string;
  items: { name: string; quantity: number; price: number; total: number }[]; total: number;
  payments: { name: string; amount: number }[]; message: string;
};

const cash = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Quebra em palavras; palavra maior que a linha é cortada em pedaços. */
export function wrap(text: string, width = COLUMNS): string[] {
  const rows: string[] = []; let row = '';
  for (let word of text.replace(/\s+/g, ' ').trim().split(' ')) {
    if (row && row.length + 1 + word.length > width) { rows.push(row); row = ''; }
    while (word.length > width) { rows.push(word.slice(0, width)); word = word.slice(width); }
    row = row ? `${row} ${word}` : word;
  }
  return row ? [...rows, row] : rows;
}
const center = (text: string) => wrap(text).map(r => ' '.repeat(Math.floor((COLUMNS - r.length) / 2)) + r);
/** Texto à esquerda e valor à direita; se não couber, o valor vai para a linha de baixo. */
function pair(left: string, right: string) {
  const rows = wrap(left); const last = rows.pop() ?? '';
  return last.length + 1 + right.length <= COLUMNS ? [...rows, last.padEnd(COLUMNS - right.length) + right] : [...rows, last, right.padStart(COLUMNS)];
}

/** O número sai grande, entre `head` e `body`. */
export function buildTicket(t: Ticket): { head: string[]; body: string[] } {
  const line = '-'.repeat(COLUMNS);
  return {
    head: [...center(t.title.toUpperCase()), line, ...center(t.sale ? 'VENDA' : 'PEDIDO')],
    body: [
      line, `Data: ${t.date}`,
      ...(t.kiosk ? wrap(`Totem: ${t.kiosk}`) : []), ...(t.customer ? wrap(`Cliente: ${t.customer}`) : []), ...(t.document ? wrap(`CPF/CNPJ: ${t.document}`) : []),
      line, ...t.items.flatMap(i => [...wrap(i.name), ...pair(`  ${i.quantity} x ${cash(i.price)}`, cash(i.total))]),
      line, ...pair('TOTAL', `R$ ${cash(t.total)}`), ...t.payments.flatMap(p => pair(p.name, `R$ ${cash(p.amount)}`)),
      line, ...(t.sale ? [] : center('AGUARDANDO PAGAMENTO')), ...center(t.message), ...center('Documento sem valor fiscal'),
    ],
  };
}

/** Medidas em milímetros: 44 letras de 0,6 em ocupam 71,3 mm dos 72 que a impressora de 80 mm imprime. */
export const TICKET_MM = { page: 80, font: 2.7, line: 3.7, big: 18, margin: 4 };
export const ticketHeight = (rows: number) => Math.ceil(rows * TICKET_MM.line + TICKET_MM.big + TICKET_MM.margin * 2 + 2);

/**
 * Valor de cada forma. `null` é a forma em que o cliente ainda não digitou: ela divide o que falta com as outras iguais.
 * `left` é quanto falta (positivo) ou passou (negativo) do total.
 */
export function splitAmounts(total: number, typed: (number | null)[]): { amounts: number[]; left: number; ok: boolean } {
  const cents = typed.map(v => v === null ? null : Math.round(v * 100));
  const rest = Math.round(total * 100) - cents.reduce<number>((s, v) => s + (v ?? 0), 0);
  let free = cents.filter(v => v === null).length; let share = Math.max(rest, 0);
  const left = free ? Math.min(rest, 0) : rest;
  const amounts = cents.map(v => { if (v !== null) return v; const part = Math.floor(share / free); share -= part; free -= 1; return part; });
  return { amounts: amounts.map(v => v / 100), left: left / 100, ok: left === 0 && amounts.length > 1 && amounts.every(v => v > 0) };
}
