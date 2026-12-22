/** Comprovante do totem para impressora térmica de 80 mm: 44 letras por linha. Sem tela e sem rede. */
export const COLUMNS = 44;

export type SplitPayment = { method: string; amount: number };
export type Ticket = {
  title: string; number: number; date: string; kiosk?: string; customer?: string; /** Já formatado. */ document?: string;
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

/** O número do pedido sai grande, entre `head` e `body`. */
export function buildTicket(t: Ticket): { head: string[]; body: string[] } {
  const line = '-'.repeat(COLUMNS);
  return {
    head: [...center(t.title.toUpperCase()), line, ...center('PEDIDO')],
    body: [
      line, `Data: ${t.date}`,
      ...(t.kiosk ? wrap(`Totem: ${t.kiosk}`) : []), ...(t.customer ? wrap(`Cliente: ${t.customer}`) : []), ...(t.document ? wrap(`CPF/CNPJ: ${t.document}`) : []),
      line, ...t.items.flatMap(i => [...wrap(i.name), ...pair(`  ${i.quantity} x ${cash(i.price)}`, cash(i.total))]),
      line, ...pair('TOTAL', `R$ ${cash(t.total)}`), ...t.payments.flatMap(p => pair(p.name, `R$ ${cash(p.amount)}`)),
      line, ...center('AGUARDANDO PAGAMENTO'), ...center(t.message), ...center('Documento sem valor fiscal'),
    ],
  };
}

/** Medidas em milímetros: 44 letras de 0,6 em ocupam 71,3 mm dos 72 que a impressora de 80 mm imprime. */
export const TICKET_MM = { page: 80, font: 2.7, line: 3.7, big: 18, margin: 4 };
export const ticketHeight = (rows: number) => Math.ceil(rows * TICKET_MM.line + TICKET_MM.big + TICKET_MM.margin * 2 + 2);

/** Duas formas diferentes que somam o total. A segunda recebe sempre o que falta. */
export function splitTotal(total: number, first: string, second: string, amount: number): SplitPayment[] | null {
  const cents = Math.round(total * 100); const part = Math.round(amount * 100);
  if (!first || !second || first === second || part <= 0 || part >= cents) return null;
  return [{ method: first, amount: part / 100 }, { method: second, amount: (cents - part) / 100 }];
}
