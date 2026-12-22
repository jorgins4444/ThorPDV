'use client';

import { FormEvent, useMemo, useState } from 'react';
import { Button, Card, DataTable, Field, FormGrid, Message, StatusBadge, type Column } from '@/components/ui';
import { formatDateTime, formatMoney, formatText, toNumber } from '@/lib/format';
import { erpSave } from './actions';

type Row = Record<string, unknown>;

const historyColumns: Column<Row>[] = [
  { key: 'created_at', header: 'Data', render: r => formatDateTime(r.created_at) },
  { key: 'product', header: 'Produto', render: r => String(r.product ?? '') },
  { key: 'product_code', header: 'Código', render: r => String(r.product_code ?? r.sku ?? '—') },
  { key: 'movement_type', header: 'Tipo', render: r => <StatusBadge>{String(r.movement_type)}</StatusBadge> },
  { key: 'quantity', header: 'Quantidade', render: r => String(r.quantity ?? 0) },
  { key: 'unit_cost', header: 'Custo', render: r => (r.unit_cost ? formatMoney(r.unit_cost) : '—') },
  { key: 'stock_location', header: 'Local Estoque', render: r => String(r.stock_location ?? 'Matriz') },
  { key: 'branch', header: 'Filial', render: r => String(r.branch ?? '') },
  { key: 'notes', header: 'Observação', render: r => formatText(r.notes) },
];

export function StockWorkspace({ products, history, locations = [], balances = [], mode = 'all' }: { products: Row[]; history: Row[]; locations?: Row[]; balances?: Row[]; mode?: 'all' | 'adjustment' }) {
  const defaultLocation = String(locations.find(l => l.is_default && l.active !== false)?.id ?? locations.find(l => l.active !== false)?.id ?? '');
  const [locationId, setLocationId] = useState(defaultLocation);
  const [product, setProduct] = useState('');
  const [type, setType] = useState(mode === 'adjustment' ? 'adjustment' : 'in');
  const [qty, setQty] = useState(1);
  const [cost, setCost] = useState(0);
  const [notes, setNotes] = useState('');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  const rows = mode === 'adjustment' ? history.filter(r => r.movement_type === 'adjustment') : history;
  const localBalances = useMemo(() => new Map(balances.filter(b => !locationId || String(b.stock_location_id) === locationId).map(b => [String(b.product_id), toNumber(b.available)])), [balances, locationId]);
  const activeLocations = locations.filter(l => l.active !== false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    const r = await erpSave('stock', { product_id: product, stock_location_id: locationId || null, movement_type: mode === 'adjustment' ? 'adjustment' : type, quantity: qty, unit_cost: cost || null, notes });
    setSaving(false);
    if (r.ok) { setMessage('Movimentação registrada e saldo do local atualizado.'); window.location.reload(); }
    else setMessage(`Não foi possível registrar: ${String(r.error ?? 'erro')}`);
  }

  return (
    <Card
      title={mode === 'adjustment' ? 'Ajuste de estoque' : 'Movimentações de estoque'}
      description="Entradas, saídas, perdas e ajustes atualizam o saldo da filial e também o Local de Estoque selecionado."
    >
      <FormGrid padded onSubmit={submit}>
        {activeLocations.length > 0 && (
          <Field label="Local de Estoque">
            <select required value={locationId} onChange={e => { setLocationId(e.target.value); setProduct(''); }}>
              {activeLocations.map(l => <option key={String(l.id)} value={String(l.id)}>{String(l.name)} — {String(l.branch_name ?? '')}</option>)}
            </select>
          </Field>
        )}
        <Field label="Produto">
          <select required value={product} onChange={e => setProduct(e.target.value)}>
            <option value="">Selecione...</option>
            {products.map(p => <option key={String(p.id)} value={String(p.id)}>{String(p.name)} — saldo local {activeLocations.length ? String(localBalances.get(String(p.id)) ?? 0) : String(p.stock ?? 0)}</option>)}
          </select>
        </Field>
        {mode !== 'adjustment' && (
          <Field label="Tipo">
            <select value={type} onChange={e => setType(e.target.value)}>
              <option value="in">Entrada</option>
              <option value="out">Saída</option>
              <option value="loss">Perda</option>
              <option value="adjustment">Ajuste</option>
            </select>
          </Field>
        )}
        <Field label={`Quantidade ${mode === 'adjustment' ? '(+ ou -)' : ''}`}>
          <input required type="number" step="0.001" value={qty} onChange={e => setQty(Number(e.target.value))} />
        </Field>
        <Field label="Custo unitário">
          <input type="number" min="0" step="0.01" value={cost} onChange={e => setCost(Number(e.target.value))} />
        </Field>
        <Field label="Motivo / documento" wide>
          <input value={notes} onChange={e => setNotes(e.target.value)} placeholder="NF de entrada, perda, acerto..." />
        </Field>
        <Button type="submit" loading={saving}>Registrar movimentação</Button>
      </FormGrid>
      <Message>{message}</Message>
      <DataTable columns={historyColumns} rows={rows} rowKey={(r, i) => String(r.id ?? i)} emptyMessage="Nenhuma movimentação registrada." />
    </Card>
  );
}
