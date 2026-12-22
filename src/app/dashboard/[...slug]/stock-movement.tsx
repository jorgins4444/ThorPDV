import { StatePill, type StateTone } from './list-kit';

const kinds: Record<string, [string, StateTone]> = {
  in: ['Entrada', 'ok'], out: ['Saída', 'warn'], loss: ['Perda', 'bad'], adjustment: ['Ajuste', 'info'], sale: ['Venda', 'warn'], purchase: ['Compra', 'ok'],
  return: ['Devolução', 'ok'], transfer_in: ['Transf. entrada', 'ok'], transfer_out: ['Transf. saída', 'warn'], reversal: ['Estorno', 'info'],
};

export function MovementPill({ type }: { type: unknown }) {
  const [name, tone] = kinds[String(type)] ?? [String(type ?? '—').replaceAll('_', ' '), 'off' as StateTone];
  return <StatePill tone={tone}>{name}</StatePill>;
}

export const stockUnits = (value: unknown) => Number(value ?? 0).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
