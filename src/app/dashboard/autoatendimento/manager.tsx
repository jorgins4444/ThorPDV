'use client';
/* eslint-disable @next/next/no-img-element -- desenhos do modelo e fotos do cadastro */

import Link from 'next/link';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ART } from '../../autoatendimento/art';
import { imagePath, KIOSK_THEMES, KIOSK_VERSION } from '@/lib/totem/self-service';
import { CashConference } from '../[...slug]/cash-conference';
import { selfServiceCash, selfServiceGet, selfServiceKioskCommand, selfServiceKioskFiscal, selfServiceKioskSave, selfServiceSettingsSave } from './actions';
import { CashPage } from './cash';
import { CategoriesPage, CategoriesPanel } from './categories';
import { Mark } from './marks';
import { ProductPicker } from './product-picker';
import { ReportsPage } from './reports';
import { explain, shrink, type CashSession, type Data, type Kiosk, type KioskCash, type Run, type Settings } from './shared';
import css from './manager.module.css';
import old from './self-service.module.css';

const PAGES = [['inicio', 'Início', 'home'], ['totens', 'Totens', 'kiosk'], ['caixa', 'Caixa', 'till'], ['produtos', 'Produtos', 'box'], ['categorias', 'Categorias', 'list'], ['pagamentos', 'Pagamentos', 'pay'], ['configuracoes', 'Configurações', 'gear'], ['relatorios', 'Relatórios', 'chart']] as const;
type PageCode = typeof PAGES[number][0];
const LATEST: Partial<Settings> = { theme: 'verde', show_logo: true, logo_id: null, show_categories: true, show_promotions: true, print_ticket: false, allow_anonymous: true };

function when(value: string | null | undefined, now: Date) {
  if (!value) return '';
  const d = new Date(value); const hour = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === now.toDateString() ? `Hoje às ${hour}` : `${d.toLocaleDateString('pt-BR')} às ${hour}`;
}
const status = (k: Kiosk) => !k.active ? { text: 'Desligado', tone: 'off' } : !k.activated ? { text: k.waiting_code ? 'Esperando código' : 'Não ativado', tone: 'wait' } : k.blocked ? { text: 'Bloqueado', tone: 'bad' } : k.online === undefined ? { text: 'Ativado', tone: 'good' } : k.online ? { text: 'Online', tone: 'good' } : { text: 'Offline', tone: 'off' };

export function Panel({ mark, title, children, className = '' }: { mark: string; title: string; children: ReactNode; className?: string }) {
  return <section className={`${css.panel} ${className}`}><header><Mark name={mark} size={26} /><h2>{title}</h2></header><div className={css.inner}>{children}</div></section>;
}
export function Tick({ checked, onChange, children, round = false }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode; round?: boolean }) {
  return <label className={`${css.tick} ${round ? css.round : ''}`}><input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />{children}</label>;
}

export function Manager() {
  const [page, setPage] = useState<PageCode>('inicio');
  const [category, setCategory] = useState('');
  const [data, setData] = useState<Data | null>(null);
  const [form, setForm] = useState<Settings | null>(null);
  const [picked, setPicked] = useState('');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState(true);
  const [now, setNow] = useState<Date | null>(null);
  const [code, setCode] = useState<{ name: string; code: string } | null>(null);
  const [device, setDevice] = useState<Device>(null);
  const [tills, setTills] = useState<KioskCash[] | null>(null);
  const [tillError, setTillError] = useState('');
  const [closing, setClosing] = useState<{ kiosk: KioskCash; cash: CashSession } | null>(null);
  const loadTills = useCallback(async () => {
    const r = await selfServiceCash().catch(() => null);
    if (r?.ok) { setTills(r.kiosks as KioskCash[]); setTillError(''); } else setTillError(explain(r?.error));
  }, []);
  const checkDevice = useCallback(async () => {
    const r = await fetch('/api/autoatendimento/ativar', { cache: 'no-store' }).then(x => x.json()).catch(() => null);
    setDevice(r?.ok ? { saved: r.gravado === true, name: String(r.nome ?? '') } : null);
  }, []);

  const load = useCallback(async (fresh = false) => {
    const r = await selfServiceGet().catch(() => null);
    setLive(Boolean(r?.ok));
    if (!r?.ok) { if (fresh) setError(explain(r?.error)); return; }
    const next = r as unknown as Data;
    setData(next);
    if (next.direct) void loadTills();
    // Atualização automática não apaga o que está sendo digitado.
    if (fresh) setForm({ ...LATEST, ...next.settings });
  }, [loadTills]);
  useEffect(() => {
    const start = window.setTimeout(() => { setNow(new Date()); void load(true); void checkDevice(); }, 0);
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 15_000);
    const clock = window.setInterval(() => setNow(new Date()), 1000);
    return () => { window.clearTimeout(start); window.clearInterval(timer); window.clearInterval(clock); };
  }, [load, checkDevice]);

  const reload = useCallback(() => void load(), [load]);
  const run: Run = useCallback(async (work, done) => {
    setBusy(true); setNote(''); setError('');
    const r = await work().catch(() => null);
    setBusy(false);
    if (!r?.ok) { setError(explain(r?.error)); return null; }
    setNote(done); await load();
    return r;
  }, [load]);

  const go = (next: PageCode, id = '') => { setPage(next); setCategory(id); setNote(''); setError(''); window.scrollTo(0, 0); };
  const copy = (text: string, done = `${text} copiado.`) => { void navigator.clipboard.writeText(text).then(() => { setError(''); setNote(done); }, () => setError('O navegador não deixou copiar.')); };
  async function kioskCode(payload: Record<string, unknown>, name: string) {
    const r = await run(() => selfServiceKioskSave(payload), '');
    if (r?.code) { setCode({ name, code: String(r.code) }); setPicked(String(r.id ?? '')); }
    return Boolean(r);
  }

  /** Ativa o totem neste mesmo aparelho, sem digitar código. */
  async function saveHere(target: { id?: string; name: string; activationCode?: string; activated?: boolean }) {
    if (device?.saved && device.name !== target.name && !window.confirm(`Este aparelho já está gravado como ${device.name || 'outro totem'}. Trocar para ${target.name}?`)) return;
    if (target.activated && !window.confirm(`${target.name} já está ativo em um aparelho, que vai parar de funcionar. Passar para este?`)) return;
    const r = await run(async () => {
      const made = target.activationCode ? { ok: true, code: target.activationCode } : await selfServiceKioskSave({ action: 'code', id: target.id });
      if (!made.ok) return made;
      return fetch('/api/autoatendimento/ativar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ codigo: made.code }) }).then(x => x.json());
    }, `Pronto: este aparelho ficou gravado como ${target.name}. É só abrir o totem.`);
    if (r) setCode(null);
    await checkDevice();
  }

  const kiosk = data?.kiosks.find(k => k.id === picked) ?? data?.kiosks.find(k => k.online) ?? data?.kiosks.find(k => k.active) ?? data?.kiosks[0];
  const ready = data && form;
  const save = (keys: (keyof Settings)[], done: string) => run(() => selfServiceSettingsSave(data?.manager ? Object.fromEntries(keys.map(k => [k, form![k]])) : { ...form }), done);
  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => setForm(f => f && ({ ...f, [key]: value }));
  const parts = ready ? { data, form, set, save, run, busy, now } : null;
  const kioskPanel = ready && <KioskPanel kiosk={kiosk} kiosks={data.kiosks} busy={busy} run={run} now={now} onPick={setPicked} onCopy={copy} onCode={kioskCode} />;
  const access = <AccessPanel kiosk={kiosk} device={device} busy={busy} onCopy={copy} onSave={saveHere} />;
  const old_ = Boolean(data && !data.manager);
  const shut = data?.direct ? (tills ?? []).filter(k => k.active && !(k.cash_ready ?? k.ready)) : [];
  const noSeries = (tills ?? []).filter(k => k.active && k.fiscal && !k.series);

  return <><div className={css.shell} data-own-style="content" data-thor-feedback-ui="true">
    <div className={css.body}>
      <div className={css.menu}>
        <nav aria-label="Seções do autoatendimento">{PAGES.map(([id, label, mark]) => <button key={id} type="button" className={page === id ? css.now : ''} aria-current={page === id ? 'page' : undefined} onClick={() => go(id)}><Mark name={mark} size={20} />{label}</button>)}</nav>
        <div className={css.state}><b data-tone={live ? 'good' : 'bad'}>{live ? 'Sistema Online' : 'Sem conexão'}</b><span>{now ? now.toLocaleString('pt-BR').replace(',', '') : '\u00a0'}</span></div>
        <button type="button" className={css.again} disabled={busy} onClick={() => { setNote(''); setError(''); void load(true); }} aria-label="Atualizar a tela"><Mark name="sync" size={22} /></button>
      </div>

      {old_ && <p className={css.warn} role="alert">Para usar as categorias, os temas, o bloqueio e os relatórios, aplique no banco a migração <b>20261230100000_self_service_manager.sql</b>.</p>}
      {shut.length > 0 && page !== 'caixa' && <p className={css.warn} role="alert">Caixa fechado em <b>{shut.map(k => k.name).join(', ')}</b>: {shut.length === 1 ? 'este totem não vende' : 'estes totens não vendem'} até você abrir.<button type="button" className={css.blue} onClick={() => go('caixa')}>Abrir caixa</button></p>}
      {noSeries.length > 0 && <p className={css.warn} role="alert"><b>{noSeries.map(k => k.name).join(', ')}</b> vende com NFC-e, mas está sem série fiscal e parou de vender.<Link href="/dashboard/fiscal/caixas" prefetch={false} className={css.blue}>Escolher a série</Link></p>}
      {error && <p className={css.bad} role="alert">{error}</p>}
      {note && <p className={css.good} role="status">{note}</p>}
      {code && <div className={css.code} role="status"><span>Código de ativação de <b>{code.name}</b></span><strong>{code.code.slice(0, 4)}-{code.code.slice(4)}</strong><span>No aparelho, abra <b>{window.location.host}/autoatendimento</b> e digite este código, ou abra nele o link de ativação. Vale 30 minutos e para um aparelho só.</span><div className={css.ends}><button type="button" className={css.blue} disabled={busy} onClick={() => void saveHere({ name: code.name, activationCode: code.code })}><Mark name="save" size={18} />Gravar neste aparelho</button><button type="button" className={css.plain} onClick={() => copy(`${kioskAddress()}#codigo=${code.code}`, 'Link de ativação copiado. Abra no aparelho do totem.')}><Mark name="copy" size={18} />Copiar link de ativação</button><button type="button" className={css.plain} onClick={() => setCode(null)}>Fechar</button></div></div>}

      {!parts || !data || !form ? <p className={css.empty}>{error ? '' : 'Carregando...'}</p> : <>
        {page === 'inicio' && <>
          <div className={css.facts}>
            <div><i><Mark name="kiosk" size={52} /></i><p><span>Totem Ativo</span><b data-tone={kiosk ? status(kiosk).tone : 'off'}>{kiosk ? status(kiosk).text : 'Nenhum'}{kiosk?.online && !kiosk.blocked && <Mark name="check" size={30} />}</b></p></div>
            <div><i><Mark name="cart" size={52} /></i><p><span>Versão da Tela</span><b>{kiosk?.screen_version ? `v${kiosk.screen_version}` : '—'}</b>{kiosk?.screen_version && kiosk.screen_version !== KIOSK_VERSION && <small>Nova: v{KIOSK_VERSION}</small>}</p></div>
            <div><i><Mark name="tag" size={48} /></i><p><span>Código do Totem</span><b>{kiosk?.code ?? '—'}{kiosk?.code && <button type="button" className={css.copy} onClick={() => copy(kiosk.code!)} aria-label="Copiar o código"><Mark name="copy" size={22} /></button>}</b></p></div>
            <div data-tone="violet"><i><Mark name="chart" size={46} /></i><p><span>Última Venda</span><b>{(now && when(kiosk?.last_sale_at, now)) || 'Nenhuma'}</b></p></div>
          </div>
          {access}
          <div className={css.split}>
            {kioskPanel}
            <LookPanel {...parts} />
            <CategoriesPanel data={data} onOpen={id => go('categorias', id)} />
            <div className={css.pile}><PayPanel {...parts} /><SafePanel {...parts} /></div>
          </div>
        </>}
        {page === 'totens' && <>{access}{kioskPanel}<KiosksPanel kiosks={data.kiosks} busy={busy} run={run} onCode={kioskCode} onPick={setPicked} /></>}
        {page === 'caixa' && <CashPage rows={tills} error={data.direct ? tillError : explain('cash_migration_missing')} busy={busy} run={run} onChanged={loadTills} onClose={(kiosk, cash) => setClosing({ kiosk, cash })} />}
        {page === 'produtos' && <Panel mark="box" title="Produtos no totem">
          <p className={css.lead}><b>{data.product_count}</b> {data.product_count === 1 ? 'produto liberado' : 'produtos liberados'}. É a mesma marcação do cadastro de produtos.{data.blocked_count > 0 && ` ${data.blocked_count} marcado(s) não aparece(m) por precisar do operador: pesável, fracionado, com controle de idade ou grade.`}</p>
          <div className={old.page}><ProductPicker explain={explain} onChanged={reload} /></div></Panel>}
        {page === 'categorias' && <CategoriesPage key={category} start={category} data={data} run={run} busy={busy} onChanged={reload} />}
        {page === 'pagamentos' && <>{data.direct && <FiscalPanel rows={tills} busy={busy} run={run} onChanged={loadTills} />}<PayPanel {...parts} full /></>}
        {page === 'configuracoes' && <div className={css.split}><TextsPanel {...parts} /><div className={css.pile}><LookPanel {...parts} /><SafePanel {...parts} /></div></div>}
        {page === 'relatorios' && <ReportsPage orders={data.orders} direct={data.direct === true} run={run} busy={busy} />}
      </>}
    </div>
  </div>
  {closing && <CashConference cashId={closing.cash.id} cash={{ pos: closing.kiosk.name, branch: closing.kiosk.branch, opened_at: closing.cash.opened_at, expected_cash: closing.cash.expected_cash }} onClose={() => setClosing(null)}
    onClosed={message => { setClosing(null); setError(''); setNote(message); void load(); }} />}</>;
}

type Device = { saved: boolean; name: string } | null;
const kioskAddress = () => `${window.location.origin}/autoatendimento`;

/** Endereço da tela do cliente e a situação do aparelho em que o gerenciador está aberto. */
function AccessPanel({ kiosk, device, busy, onCopy, onSave }: { kiosk?: Kiosk; device: Device; busy: boolean; onCopy: (t: string, done?: string) => void; onSave: (k: Kiosk) => Promise<void> }) {
  const address = kioskAddress();
  return <section className={css.access} aria-label="Link do totem">
    <i><Mark name="link" size={26} /></i>
    <p><span>Link do totem</span><a href="/autoatendimento" target="_blank" rel="noopener">{address.replace(/^https?:\/\//, '')}</a>
      <small>{!device ? 'Abra este endereço no aparelho do cliente.' : device.saved ? <><Mark name="check" size={16} />Este aparelho está gravado{device.name && <> como <b>{device.name}</b></>}. Ele abre direto, sem pedir código.</> : 'Este aparelho ainda não está gravado como totem.'}</small></p>
    <div>
      {device && !device.saved && kiosk && <button type="button" className={css.plain} disabled={busy} onClick={() => void onSave(kiosk)}><Mark name="save" size={18} />Gravar neste aparelho</button>}
      <button type="button" className={css.plain} onClick={() => onCopy(address, 'Link do totem copiado.')}><Mark name="copy" size={18} />Copiar link</button>
      <a className={css.blue} href="/autoatendimento" target="_blank" rel="noopener"><Mark name="link" size={18} />Abrir totem</a>
    </div>
  </section>;
}

type KioskProps = { kiosk?: Kiosk; kiosks: Kiosk[]; busy: boolean; run: Run; now: Date | null; onPick: (id: string) => void; onCopy: (t: string) => void; onCode: (p: Record<string, unknown>, name: string) => Promise<boolean> };
function KioskPanel({ kiosk: k, kiosks, busy, run, now, onPick, onCopy, onCode }: KioskProps) {
  const [name, setName] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const send = (action: 'block' | 'unblock' | 'restart' | 'refresh', done: string) => void run(() => selfServiceKioskCommand(k!.id, action), done);
  const s = k && status(k);
  return <Panel mark="kiosk" title="Dados do Totem"><div className={css.device}>
    <img src="/icons/gerenciador-totem.webp" alt="" />
    {!k || !s ? <form className={css.start} onSubmit={e => { e.preventDefault(); void onCode({ action: 'create', name: draft }, draft); }}>
      <p>Nenhum totem criado ainda. Dê um nome para receber o código de ativação do aparelho.</p>
      <input className={css.entry} value={draft} maxLength={60} onChange={e => setDraft(e.target.value)} placeholder="Ex.: Totem Loja Principal" aria-label="Nome do totem" /><button className={css.blue} disabled={busy || !draft.trim()}><Mark name="plus" size={18} />Criar totem</button></form>
      : <div className={css.details}>
        {kiosks.length > 1 && <label className={css.which}>Totem<select value={k.id} onChange={e => { onPick(e.target.value); setName(null); }}>{kiosks.map(x => <option key={x.id} value={x.id}>{x.code ? `${x.code} · ` : ''}{x.name}</option>)}</select></label>}
        <dl>
          <dt>Nome do Totem:</dt><dd>{name === null ? <span className={css.wide}>{k.name}<button type="button" onClick={() => setName(k.name)} aria-label="Mudar o nome"><Mark name="pencil" size={19} /></button></span>
            : <form className={css.rename} onSubmit={e => { e.preventDefault(); void run(() => selfServiceKioskSave({ action: 'rename', id: k.id, name }), 'Nome do totem salvo.').then(r => { if (r) setName(null); }); }}><input className={css.entry} autoFocus value={name} maxLength={60} onChange={e => setName(e.target.value)} aria-label="Nome do totem" /><button className={css.blue} disabled={busy || !name.trim()}>Salvar</button></form>}</dd>
          <dt>Código:</dt><dd><span>{k.code ?? '—'}{k.code && <button type="button" onClick={() => onCopy(k.code!)} aria-label="Copiar o código"><Mark name="copy" size={19} /></button>}</span></dd>
          <dt>Status:</dt><dd><span className={css.dot} data-tone={s.tone}>{s.text}</span></dd>
          <dt>IP / Conexão:</dt><dd><span>{k.ip || 'Ainda não informado'}{k.online && <Mark name="wifi" size={21} />}</span></dd>
          <dt>Última Atividade:</dt><dd><span>{(now && when(k.last_seen_at, now)) || 'Nenhuma'}</span></dd>
        </dl>
        <div className={css.acts}>{k.active && k.activated ? <>
          <button type="button" className={css.blue} disabled={busy} title="Recarrega na hora e apaga o pedido em andamento" onClick={() => { if (window.confirm(`Reiniciar ${k.name}? Se alguém estiver comprando, o pedido em andamento será apagado.`)) send('restart', 'O totem reinicia em até um minuto.'); }}><Mark name="power" size={20} />Reiniciar</button>
          <button type="button" className={css.blue} disabled={busy} title="Recarrega assim que ninguém estiver usando" onClick={() => send('refresh', 'O totem atualiza em até um minuto, quando ninguém estiver usando.')}><Mark name="sync" size={20} />Atualizar</button>
          {k.blocked ? <button type="button" className={css.green} disabled={busy} onClick={() => send('unblock', 'Totem liberado. Ele volta em até um minuto.')}><Mark name="lock" size={19} />Desbloquear</button>
            : <button type="button" className={css.red} disabled={busy} onClick={() => { if (window.confirm(`Bloquear ${k.name}? Ele deixa de vender até você desbloquear.`)) send('block', 'Totem bloqueado. Novas vendas já são recusadas; a tela muda em até um minuto.'); }}><Mark name="lock" size={19} />Bloquear</button>}</>
          : <button type="button" className={css.blue} disabled={busy} onClick={() => void onCode({ action: 'code', id: k.id }, k.name)}><Mark name="tag" size={18} />Gerar código de ativação</button>}</div>
      </div>}
  </div></Panel>;
}

function KiosksPanel({ kiosks, busy, run, onCode, onPick }: { kiosks: Kiosk[]; busy: boolean; run: Run; onCode: KioskProps['onCode']; onPick: (id: string) => void }) {
  const [name, setName] = useState('');
  return <Panel mark="kiosk" title="Todos os totens">
    {kiosks.length > 0 && <ul className={css.rows}>{kiosks.map(k => { const s = status(k); return <li key={k.id}>
      <button type="button" className={css.pickRow} onClick={() => { onPick(k.id); window.scrollTo(0, 0); }}><b>{k.name}</b><small>{[k.code, k.branch].filter(Boolean).join(' · ')}</small></button>
      <span className={css.dot} data-tone={s.tone}>{s.text}</span>
      <button type="button" className={css.plain} disabled={busy} onClick={() => void onCode({ action: 'code', id: k.id }, k.name)}>{k.activated ? 'Trocar aparelho' : 'Gerar código'}</button>
      {k.active && <button type="button" className={css.plain} disabled={busy} onClick={() => { if (window.confirm(`Desligar o totem ${k.name}? Ele para na hora e só volta com um código novo.`)) void run(() => selfServiceKioskSave({ action: 'disable', id: k.id }), `Totem ${k.name} desligado.`); }}>Desligar</button>}</li>; })}</ul>}
    <form className={css.line} onSubmit={e => { e.preventDefault(); void onCode({ action: 'create', name }, name).then(ok => { if (ok) setName(''); }); }}><input className={css.entry} value={name} maxLength={60} onChange={e => setName(e.target.value)} placeholder="Nome do novo totem. Ex.: Entrada" aria-label="Nome do novo totem" /><button className={css.blue} disabled={busy || !name.trim()}><Mark name="plus" size={18} />Criar totem</button></form>
  </Panel>;
}

type Parts = { data: Data; form: Settings; set: <K extends keyof Settings>(key: K, value: Settings[K]) => void; save: (keys: (keyof Settings)[], done: string) => Promise<unknown>; run: Run; busy: boolean };
const SOON = 'Os totens atualizam em até um minuto.';

function LookPanel({ data, form, set, save, run, busy: working }: Parts) {
  const busy = working || !data.manager;
  const theme = KIOSK_THEMES.find(t => t.code === form.theme) ?? KIOSK_THEMES[0];
  const logo = form.logo_id ? imagePath(form.logo_id) : ART.logo;
  async function upload(file: File | undefined) {
    if (!file) return;
    const r = await run(async () => { try { return await selfServiceSettingsSave({ logo: await shrink(file, 320) }); } catch { return { ok: false, error: 'invalid_image' }; } }, `Logo salvo. ${SOON}`);
    if (r) { const fresh = await selfServiceGet().catch(() => null); if (fresh?.ok) set('logo_id', (fresh.settings as Settings).logo_id); }
  }
  return <Panel mark="palette" title="Personalização da Tela"><div className={css.look}>
    <div><h3>Tema Atual:</h3>
      <div className={css.mini} style={{ '--head': theme.head, '--btn': theme.button, '--soft': theme.soft } as React.CSSProperties} role="img" aria-label={`Prévia do tema ${theme.name}`}>
        <div>{form.show_logo && <img src={logo} alt="" />}<b>{form.title || 'Sua loja'}</b></div>
        <section><img src={ART.scene} alt="" />{form.show_categories && <em>Categorias</em>}</section><aside><b>Seu Carrinho</b><i>Total: R$ 0,00</i><u>Finalizar Pagamento</u></aside></div></div>
    <div className={css.opts}><label className={css.which}>Selecione um tema:<select value={form.theme} onChange={e => set('theme', e.target.value)}>{KIOSK_THEMES.map(t => <option key={t.code} value={t.code}>{t.name}</option>)}</select></label>
      <Tick checked={form.show_logo} onChange={v => set('show_logo', v)}>Exibir logo da empresa</Tick>
      <Tick checked={form.show_categories} onChange={v => set('show_categories', v)}>Mostrar categorias</Tick>
      <Tick checked={form.show_promotions} onChange={v => set('show_promotions', v)}>Exibir promoções</Tick></div>
    <div className={css.ends}><label className={css.plain} aria-disabled={busy}>{form.logo_id ? 'Trocar logo' : 'Enviar logo'}<input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={e => { void upload(e.target.files?.[0]); e.target.value = ''; }} /></label>
      <button type="button" className={css.blue} disabled={busy} onClick={() => void save(['theme', 'show_logo', 'show_categories', 'show_promotions'], `Personalização salva. ${SOON}`)}><Mark name="brush" size={22} />Salvar Personalização</button></div>
  </div></Panel>;
}

function PayPanel({ data, form, set, save, busy, full = false }: Parts & { full?: boolean }) {
  const has = (code: string) => data.available_methods.some(m => m.code === code);
  const cards = ['credit_card', 'debit_card'].filter(has);
  const on = (codes: string[]) => codes.some(c => form.methods.includes(c));
  const flip = (codes: string[]) => set('methods', on(codes) ? form.methods.filter(m => !codes.includes(m)) : [...form.methods, ...codes]);
  const tile = (codes: string[], label: string, mark: ReactNode) => codes.length > 0 && <button type="button" className={css.way} aria-pressed={on(codes)} onClick={() => flip(codes)}>{mark}<b>{label}</b><em>{on(codes) ? <>Ativo<Mark name="check" size={20} /></> : 'Inativo'}</em></button>;
  const pix = <svg width="60" height="60" viewBox="0 0 24 24" fill="#1fb89a" aria-hidden="true"><path d="m12 .8 4.300 4.300c-1 .1-1.900.5-2.600 1.200L12 8 10.300 6.300A4.300 4.300 0 0 0 7.700 5.100ZM5.800 7h1.400c.7 0 1.300.3 1.800.7L11.200 10a1.200 1.200 0 0 0 1.600 0L15 7.700c.5-.4 1.100-.7 1.800-.7h1.400l5 5-5 5h-1.400c-.7 0-1.300-.3-1.800-.7L12.800 14a1.200 1.200 0 0 0-1.600 0L9 16.300c-.5.4-1.100.7-1.800.7H5.800l-5-5Zm6.200 9 1.700 1.700c.7.7 1.600 1.100 2.600 1.200L12 23.200l-4.300-4.300c1-.1 1.900-.5 2.600-1.200Z" /></svg>;
  return <Panel mark="pay" title="Configurações de Pagamento"><div className={css.pay}>
    <div className={css.ways}>{tile(has('pix') ? ['pix'] : [], 'PIX', pix)}{!full && tile(cards, 'Cartão de Crédito/Débito', <Mark name="pay" size={62} />)}
      {full && cards.map(c => <span key={c}>{tile([c], c === 'credit_card' ? 'Cartão de Crédito' : 'Cartão de Débito', <Mark name="pay" size={62} />)}</span>)}
      {has('cash') && tile(['cash'], 'Dinheiro', <svg width="60" height="60" viewBox="0 0 24 24" fill="none" stroke="#15803d" strokeWidth="1.8" aria-hidden="true"><path d="M1 6h22v12H1Z" /><circle cx="12" cy="12" r="3.200" /><path d="M4.500 9.500v5m15-5v5" /></svg>)}
      {!data.available_methods.length && <p className={css.lead}>Ative PIX, cartão ou dinheiro em Opções de Vendas.</p>}</div>
    <div className={css.opts}>
      <Tick round checked={form.ask_name} onChange={v => set('ask_name', v)}>Perguntar o nome</Tick>
      <Tick round checked={form.ask_document} onChange={v => set('ask_document', v)}>Oferecer CPF na nota</Tick>
      {data.manager && <Tick round checked={form.print_ticket} onChange={v => set('print_ticket', v)}>Imprimir comprovante (44 colunas)</Tick>}
      <button type="button" className={css.blue} disabled={busy} onClick={() => void save(['methods', 'ask_name', 'ask_document', 'print_ticket'], `Pagamentos salvos. ${SOON}`)}><Mark name="save" size={21} />Salvar Configurações</button></div>
    {full && <p className={css.lead}>{data.direct ? <>O cliente escolhe uma forma, ou divide o valor em até três, e a venda entra na hora no caixa do totem. <b>O totem ainda não confere o pagamento:</b> a venda é gravada como paga com a forma que o cliente escolheu. Deixe a maquininha ou o QR do Pix ao lado e compare os valores ao fechar o caixa. Só deixe Dinheiro ativo se houver quem receba.</> : 'O cliente escolhe uma forma, ou divide o valor em até três, e paga no caixa com o número do pedido.'} Desconto, venda a prazo e crédito da loja não existem no autoatendimento. Na venda com NFC-e, o totem imprime o DANFE no lugar do comprovante. O comprovante de 44 colunas sai na impressora padrão do aparelho, em papel de 80 mm. Para sair sem a janela de impressão, abra o Chrome do totem com --kiosk-printing.</p>}
  </div></Panel>;
}

/** Cada totem vende com NFC-e ou sem nota. A série vem de Fiscal > Caixas x Série. */
function FiscalPanel({ rows, busy, run, onChanged }: { rows: KioskCash[] | null; busy: boolean; run: Run; onChanged: () => Promise<void> }) {
  const list = (rows ?? []).filter(k => k.active);
  const set = async (k: KioskCash, on: boolean) => { if (Boolean(k.fiscal) === on) return; const r = await run(() => selfServiceKioskFiscal(k.id, on), on ? `${k.name} agora vende com NFC-e. ${SOON}` : `${k.name} agora vende sem nota fiscal. ${SOON}`); if (r) await onChanged(); };
  return <Panel mark="list" title="Venda fiscal ou não fiscal">
    {!rows ? <p className={css.empty}>Carregando...</p> : list.some(k => k.fiscal === undefined) ? <p className={css.lead}>Para vender com NFC-e, aplique no banco a migração <b>20261231130000_self_service_fiscal.sql</b>.</p> : <>
      {list.length ? <ul className={css.rows}>{list.map(k => <li key={k.id}><span><b>{k.name}</b></span><small>{k.code}{k.series ? ` · série ${k.series.padStart(3, '0')}` : ' · sem série fiscal'}</small>
        {!k.series && <Link href="/dashboard/fiscal/caixas" prefetch={false} className={css.plain}>Escolher a série</Link>}
        <button type="button" className={k.fiscal ? css.plain : css.blue} aria-pressed={!k.fiscal} disabled={busy} onClick={() => void set(k, false)}>Não fiscal</button>
        <button type="button" className={k.fiscal ? css.blue : css.plain} aria-pressed={k.fiscal === true} disabled={busy || (!k.series && !k.fiscal)} onClick={() => void set(k, true)}>Fiscal (NFC-e)</button></li>)}</ul> : <p className={css.lead}>Crie um totem em <b>Totens</b> primeiro.</p>}
      <p className={css.lead}>Para ligar a NFC-e, o totem precisa de uma série só dele em <b>Fiscal &gt; Caixas × Série Fiscal</b> e a empresa, do certificado A1. Se a SEFAZ não responder, a venda fica gravada e a nota aparece em <b>Caixa</b> para emitir de novo.</p></>}
  </Panel>;
}

function SafePanel({ data, form, set, run, busy: working }: Parts) {
  const busy = working || !data.manager;
  const [pin, setPin] = useState('');
  const [show, setShow] = useState(false);
  const save = async () => { const r = await run(() => selfServiceSettingsSave({ allow_anonymous: form.allow_anonymous, ...(pin ? { pin } : {}) }), pin ? 'Senha e regras salvas.' : `Regras salvas. ${SOON}`); if (r) setPin(''); };
  return <Panel mark="shield" title="Segurança e Controle"><form className={css.safe} onSubmit={e => { e.preventDefault(); void save(); }}>
    <i><Mark name="lock" size={50} /></i>
    <label className={css.which}>Senha de Acesso:<span><input type={show ? 'text' : 'password'} inputMode="numeric" autoComplete="new-password" value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))} placeholder={data.has_pin ? '•••••••••' : '4 a 8 números'} /><button type="button" onClick={() => setShow(v => !v)} aria-label={show ? 'Esconder a senha' : 'Mostrar a senha digitada'}><Mark name="eye" size={22} /></button></span></label>
    <div><Tick checked={form.allow_anonymous} onChange={v => set('allow_anonymous', v)}>Permitir vendas sem cadastro</Tick><button className={css.blue} disabled={busy || (pin.length > 0 && pin.length < 4)}><Mark name="save" size={21} />Salvar</button></div>
    <small>{data.has_pin ? 'Senha definida. ' : ''}No totem, segure o logo por três segundos e digite a senha para abrir o menu de serviço.{data.has_pin && <button type="button" disabled={busy} onClick={() => { if (window.confirm('Remover a senha? O menu de serviço deixa de abrir no totem.')) void run(() => selfServiceSettingsSave({ pin: '' }), 'Senha removida.'); }}>Remover senha</button>}{!form.allow_anonymous && ' O cliente precisará informar o CPF.'}</small>
  </form></Panel>;
}

function TextsPanel({ form, set, save, busy }: Parts) {
  return <Panel mark="gear" title="Textos e tempo da tela"><form className={css.texts} onSubmit={e => { e.preventDefault(); void save(['title', 'welcome', 'finish_message', 'idle_seconds'], `Textos salvos. ${SOON}`); }}>
    <label className={css.which}>Nome da loja<input className={css.entry} value={form.title} maxLength={60} onChange={e => set('title', e.target.value)} /></label>
    <label className={css.which}>Frase abaixo do nome<input className={css.entry} value={form.welcome} maxLength={120} onChange={e => set('welcome', e.target.value)} /></label>
    <label className={css.which}>Aviso no fim da compra<input className={css.entry} value={form.finish_message} maxLength={160} onChange={e => set('finish_message', e.target.value)} /></label>
    <label className={css.which}>Apagar pedido sem uso após (segundos)<input className={css.entry} type="number" min={30} max={600} value={form.idle_seconds} onChange={e => set('idle_seconds', Number(e.target.value))} /></label>
    <button className={css.blue} disabled={busy}><Mark name="save" size={21} />Salvar textos</button></form></Panel>;
}
