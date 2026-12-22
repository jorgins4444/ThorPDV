'use client';

import { useMemo, useState, useTransition } from 'react';
import { DataList, FormCard, Notice } from './data-list';
import { KitIcon, KpiCards, RowMenu, StatePill, type StateTone } from './list-kit';
import { pdvDeviceList, pdvGenerateEnrollment, pdvReconnectDevice, pdvSetDeviceStatus, pdvRemoveDevice } from './pdv-device-actions';

type Row = Record<string, unknown>;

function text(value: unknown) { return value == null ? '' : String(value); }
function num(value: unknown) { const n = Number(value ?? 0); return Number.isFinite(n) ? n : 0; }
function when(value: unknown) { if (!value) return 'Nunca'; const d = new Date(String(value)); return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleString('pt-BR'); }
function healthLabel(value: unknown) { const v=text(value); return v==='healthy'?'Saudável':v==='warning'?'Atenção':v==='blocked'?'Bloqueado':v==='reconnect_required'?'Reconexão pendente':'Offline'; }

const healthTone: Record<string, StateTone> = { healthy: 'ok', warning: 'warn', blocked: 'bad', reconnect_required: 'warn' };

export function PdvDeviceWorkspace({ posRegisters, initialDevices }: { posRegisters: Row[]; initialDevices: Row[] }) {
  const [devices, setDevices] = useState(initialDevices);
  const [posId, setPosId] = useState(text(posRegisters[0]?.id));
  const [label, setLabel] = useState('Caixa principal');
  const [enrollment, setEnrollment] = useState<{ code?: string; expires_at?: string; pos_name?: string; reconnect?: boolean } | null>(null);
  const [message, setMessage] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const online = useMemo(() => devices.filter((d) => text(d.status) === 'online').length, [devices]);
  const withPending = useMemo(() => devices.filter((d) => num(d.queue_pending) > 0 || num(d.queue_rejected) > 0).length, [devices]);

  const refresh = () => startTransition(async () => {
    const result = await pdvDeviceList();
    if (result.ok) setDevices(result.data);
  });

  const generate = () => startTransition(async () => {
    if (!posId) return setMessage('Cadastre ou selecione um caixa/PDV antes de gerar a ativação.');
    setMessage('');
    const result = await pdvGenerateEnrollment(posId, label);
    if (!result.ok) return setMessage(text(result.error || 'Não foi possível gerar o código.'));
    setEnrollment({ code: text(result.code), expires_at: text(result.expires_at), pos_name: text(result.pos_name) });
  });

  const reconnect = (id: string) => startTransition(async () => {
    if (!window.confirm('Refazer a conexão deste terminal? O ThorPDV será marcado para reconexão e pedirá automaticamente o novo código. As vendas locais permanecem preservadas.')) return;
    setMessage('');
    const result = await pdvReconnectDevice(id);
    if (!result.ok) return setMessage(text(result.error || 'Não foi possível preparar a reconexão.'));
    setEnrollment({ code: text(result.code), expires_at: text(result.expires_at), pos_name: text(result.pos_name), reconnect: true });
    setFormOpen(true);
    setMessage('Reconexão preparada. O ThorPDV compatível detectará a alteração automaticamente e abrirá a tela para informar este novo código. Não é necessário apagar vendas ou a base local.');
    await refresh();
  });

  const setStatus = (id: string, status: 'offline'|'blocked') => startTransition(async () => {
    const result = await pdvSetDeviceStatus(id, status);
    if (!result.ok) setMessage(text(result.error || 'Não foi possível alterar o terminal.'));
    await refresh();
  });

  const remove = (id: string, name: string) => {
    if (!window.confirm(`Remover o terminal "${name}"? O acesso será revogado permanentemente, incluindo sincronização e vendas online. O histórico de vendas será preservado. Dados locais ainda não sincronizados NÃO serão transferidos automaticamente. Confirma?`)) return;
    startTransition(async () => {
      setMessage('');
      const result = await pdvRemoveDevice(id);
      if (!result.ok) return setMessage(text(result.error || 'Não foi possível remover o terminal.'));
      setMessage('Terminal removido e credenciais revogadas. Histórico preservado.');
      await refresh();
    });
  };

  return <div className="lk">
    <Notice text={message} onClose={() => setMessage('')}/>
    <KpiCards label="Resumo dos terminais" items={[
      { label: 'Terminais', value: devices.length, icon: 'layers', tone: 'blue' }, { label: 'Online', value: online, icon: 'check', tone: 'green' },
      { label: 'Com fila pendente ou erro', value: withPending, icon: 'clock', tone: 'orange' }, { label: 'Bloqueados', value: devices.filter(d => text(d.status) === 'blocked').length, icon: 'stop', tone: 'purple' },
    ]}/>
    {formOpen && <FormCard title={enrollment?.reconnect ? 'Reconectar ThorPDV Desktop' : 'Ativar ThorPDV Desktop'} hint="Gere um código de uso único e informe no computador Windows que ficará no caixa." onClose={() => { setFormOpen(false); setEnrollment(null); }}>
      <div className="pdv-device-form">
        <label><span>Caixa / PDV</span><select value={posId} onChange={(e)=>setPosId(e.target.value)}>{posRegisters.map((p)=><option key={text(p.id)} value={text(p.id)}>{text(p.name) || text(p.code) || 'PDV'}</option>)}</select></label>
        <label><span>Identificação</span><input value={label} onChange={(e)=>setLabel(e.target.value)} placeholder="Ex.: Caixa 01 - Balcão" /></label>
        <button type="button" className="pdv-device-primary" onClick={generate} disabled={pending}>{pending?'Gerando...':'Gerar código de ativação'}</button>
      </div>
      {enrollment?.code ? <div className="pdv-enrollment-code"><small>{enrollment.reconnect?'Novo código de reconexão':'Código de ativação'}</small><strong>{enrollment.code}</strong><p>Expira em {when(enrollment.expires_at)} e só pode ser usado uma vez.</p></div> : null}

      <div className="pdv-device-flow"><span>1. Parear</span><b>→</b><span>2. Baixar catálogo</span><b>→</b><span>3. Vender offline/online</span><b>→</b><span>4. Subir vendas/estoque</span></div>
    </FormCard>}

    <DataList label="terminais" noun="terminais" rows={devices} busy={pending} rowKey={d => text(d.id)} empty="Nenhum ThorPDV Desktop foi ativado ainda" hint="Pesquisar por terminal, caixa ou filial..." find={d => `${text(d.name)} ${text(d.hostname)} ${text(d.pos_name)} ${text(d.branch_name)}`}
      buttons={<><button type="button" className="lk-plain" onClick={refresh} disabled={pending}><KitIcon name="refresh"/>Atualizar</button><button type="button" className="lk-main" onClick={() => { setEnrollment(null); setFormOpen(true); }}><KitIcon name="plus"/>Ativar Terminal</button></>}
      columns={[
        { header: 'Situação', cell: d => <StatePill tone={healthTone[text(d.sync_health || d.status)] ?? 'off'}>{healthLabel(d.sync_health || d.status)}</StatePill> },
        { header: 'Terminal', cell: d => <><b>{text(d.name)}</b><small>{text(d.hostname) || text(d.machine_id)} · v{text(d.app_version) || '—'}</small></> },
        { header: 'PDV / Filial', cell: d => <><b>{text(d.pos_name) || '—'}</b><small>{text(d.branch_name)}</small></> },
        { header: 'Fila local', cell: d => <><b>{num(d.queue_pending)} pendente(s)</b><small>{num(d.queue_rejected) > 0 ? `${num(d.queue_rejected)} com erro` : `${num(d.queue_synced)} sincronizado(s)`}</small>{d.last_sync_error ? <small className="lk-minus">{text(d.last_sync_error)}</small> : null}</> },
        { header: 'Última atividade', cell: d => <><b>Venda: {when(d.last_sale_sync_at)}</b><small>Contato: {when(d.last_seen_at)}</small><small>Envio: {when(d.last_push_at)} · Recebimento: {when(d.last_pull_at)}</small></> },
      ]}
      acts={d => <RowMenu label={`Ações do terminal ${text(d.name)}`} items={pending ? [] : [
        { label: 'Refazer conexão', onSelect: () => reconnect(text(d.id)) },
        { label: text(d.status) === 'blocked' ? 'Desbloquear' : 'Bloquear', onSelect: () => setStatus(text(d.id), text(d.status) === 'blocked' ? 'offline' : 'blocked') },
        { label: 'Remover terminal', danger: true, onSelect: () => remove(text(d.id), text(d.name)) },
      ]}/>}
    />

    <section className="pdv-device-card pdv-device-info">
      <h3>Sincronização bidirecional e offline</h3>
      <div className="pdv-sync-capabilities"><div><b>↓ Gestão → PDV</b><span>Produtos, códigos, preços, promoções, clientes, estoque, usuários e permissões.</span></div><div><b>↑ PDV → Gestão</b><span>Vendas, itens, pagamentos, caixa, devoluções, cancelamentos e dados que movimentam estoque/financeiro.</span></div><div><b>Consistência offline</b><span>O saldo local preserva o impacto de vendas ainda pendentes mesmo durante novos downloads do Gestão.</span></div><div><b>Retentativa inteligente</b><span>Timeout e backoff exponencial reduzem falhas em redes instáveis e evitam excesso de chamadas.</span></div></div>
    </section>
  </div>;
}
