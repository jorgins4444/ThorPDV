'use client';

import { FormEvent, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Field, FormGrid } from '@/components/ui';
import { formatDateTime, formatMoney, formatText, toNumber } from '@/lib/format';
import { erpSave } from './actions';
import { DataList, FormCard, Notice } from './data-list';
import { KitIcon, KpiCards } from './list-kit';
import { MovementPill, stockUnits } from './stock-movement';

type Row = Record<string, unknown>;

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
  const [formOpen, setFormOpen] = useState(false);
  const router = useRouter();

  const rows = mode === 'adjustment' ? history.filter(r => r.movement_type === 'adjustment') : history;
  const localBalances = useMemo(() => new Map(balances.filter(b => !locationId || String(b.stock_location_id) === locationId).map(b => [String(b.product_id), toNumber(b.available)])), [balances, locationId]);
  const activeLocations = locations.filter(l => l.active !== false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    const r = await erpSave('stock', { product_id: product, stock_location_id: locationId || null, movement_type: mode === 'adjustment' ? 'adjustment' : type, quantity: qty, unit_cost: cost || null, notes });
    setSaving(false);
    if (r.ok) { setMessage('Movimentação registrada e saldo do local atualizado.'); setFormOpen(false); setProduct(''); setQty(1); setCost(0); setNotes(''); router.refresh(); }
    else setMessage(`Não foi possível registrar: ${String(r.error ?? 'erro')}`);
  }

  const how = (...kinds: string[]) => rows.filter(r => kinds.includes(String(r.movement_type))).length;

  return (
    <div className="lk">
      <Notice text={message} onClose={() => setMessage('')}/>
      <KpiCards label="Resumo das movimentações" items={[
        { label: 'Movimentações', value: rows.length, icon: 'layers', tone: 'blue' },
        { label: 'Entradas', value: how('in', 'purchase', 'transfer_in', 'return'), icon: 'plus', tone: 'green' },
        { label: 'Saídas e perdas', value: how('out', 'sale', 'loss', 'transfer_out'), icon: 'box', tone: 'orange' },
        { label: 'Ajustes', value: how('adjustment'), icon: 'pencil', tone: 'purple' },
      ]}/>
      {formOpen && <FormCard title={mode === 'adjustment' ? 'Novo ajuste de estoque' : 'Nova movimentação'} hint="Entradas, saídas, perdas e ajustes atualizam o saldo da filial e do Local de Estoque selecionado." onClose={() => setFormOpen(false)}>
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
      </FormCard>}
      <DataList label="movimentações" noun="movimentações" rows={rows} rowKey={(r, i) => String(r.id ?? i)} empty="Nenhuma movimentação encontrada" hint="Pesquisar por produto, código, local ou observação..." find={r => `${String(r.product ?? '')} ${String(r.product_code ?? '')} ${String(r.sku ?? '')} ${String(r.stock_location ?? '')} ${String(r.notes ?? '')}`}
        buttons={!formOpen && <button type="button" className="lk-main" onClick={() => { setMessage(''); setFormOpen(true); }}><KitIcon name="plus"/>{mode === 'adjustment' ? 'Novo Ajuste' : 'Nova Movimentação'}</button>}
        columns={[
          { header: 'Tipo', cell: r => <MovementPill type={r.movement_type}/> },
          { header: 'Data', cell: r => formatDateTime(r.created_at) },
          { header: 'Produto', cell: r => <><b>{String(r.product ?? '—')}</b><small>Cód. {String(r.product_code ?? r.sku ?? '—')}</small></> },
          { header: 'Local / Filial', cell: r => <><b>{String(r.stock_location ?? 'Matriz')}</b><small>{String(r.branch ?? '')}</small></> },
          { header: 'Observação', cell: r => formatText(r.notes) },
          { header: 'Custo', align: 'right', cell: r => (r.unit_cost ? formatMoney(r.unit_cost) : '—') },
          { header: 'Quantidade', align: 'right', cell: r => stockUnits(r.quantity) },
        ]}
      />
    </div>
  );
}
