'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api, kvDelete, kvGet, kvSet, queueAll, queueDelete, queueGet, queuePut, registerTotemWorker } from '@/lib/totem/store';
import { num, type QueuedSale, type TotemProduct } from '@/lib/totem/rules';

type Row = Record<string, unknown>;
export type TotemOptions = { payment_methods: Row[]; payment_terms: Row[]; card_brands: Row[]; card_acquirers: Row[]; credit_installments: Row[]; card_interest_to_customer?: boolean };
export type SelfOrder = { id: string; number: number; customer_name: string | null; consumer_document: string | null; payment_method: string; payments?: { method: string; amount: number }[] | null; total: number; created_at: string; kiosk: string | null; items: { product_id: string; name: string; quantity: number; price: number }[] };
export type Snapshot = { staffId: string; operator: string; branch: string; cash: { business_date: string; pos: string } | null; selfService: boolean; options: TotemOptions; at: string };
type Catalog = { products: TotemProduct[]; tableId: string | null; at: string };
/** ready: pronto para vender · login: precisa entrar · blocked: outro impedimento, com o motivo */
export type Phase = 'loading' | 'ready' | 'login' | 'blocked';

const KEEP_SENT_DAYS = 3;
const CATALOG_EVERY = 5 * 60_000;
const cleanProduct = (p: Row): TotemProduct => ({ ...(p as unknown as TotemProduct), price: num(p.price), stock: num(p.stock), barcodes: Array.isArray(p.barcodes) ? p.barcodes.map(String) : [] });

/** Dados do totem: usa o que está guardado no aparelho e atualiza quando há internet. */
export function useTotem() {
  const [phase, setPhase] = useState<Phase>('loading');
  const [problem, setProblem] = useState('');
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [queue, setQueue] = useState<QueuedSale[]>([]);
  const [orders, setOrders] = useState<SelfOrder[]>([]);
  const [online, setOnline] = useState(true);
  const [needLogin, setNeedLogin] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [bootedOffline, setBootedOffline] = useState(false);
  const snap = useRef<Snapshot | null>(null);
  const cat = useRef<Catalog | null>(null);
  const sending = useRef(new Set<string>());
  const flushing = useRef(false);

  const keepCatalog = useCallback(async (next: Catalog | null) => {
    cat.current = next; setCatalog(next);
    await (next ? kvSet('catalog', next) : kvDelete('catalog')).catch(() => {});
  }, []);
  const reloadQueue = useCallback(async () => setQueue(await queueAll().catch(() => [])), []);

  const loadCatalog = useCallback(async () => {
    setRefreshing(true);
    const products: TotemProduct[] = [];
    let after = ''; let tableId: string | null = null; let ok = false;
    for (let page = 0; page < 200; page++) {
      const r = await api(`/api/totem/catalogo${after ? `?depois=${after}` : ''}`);
      if (!r.ok || !Array.isArray(r.data)) break;
      if (!after) tableId = (r.price_table_id as string | null) ?? null;
      products.push(...(r.data as Row[]).map(cleanProduct));
      after = String(r.next ?? '');
      if (!after) { ok = true; break; }
    }
    // Lista incompleta não substitui a guardada.
    if (ok) {
      products.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
      await keepCatalog({ products, tableId, at: new Date().toISOString() });
    }
    setRefreshing(false);
    return ok;
  }, [keepCatalog]);

  /** Atualiza operador, caixa e pedidos. Devolve true quando o servidor respondeu com a sessão válida. */
  const refresh = useCallback(async (full = false) => {
    const wantOptions = full || !snap.current;
    const r = await api(`/api/totem/contexto${wantOptions ? '?completo=1' : ''}`);
    if (r.ok) {
      const old = snap.current;
      const next: Snapshot = {
        staffId: String(r.staff_id), operator: String(r.operator ?? ''), branch: String(r.branch ?? ''), cash: (r.cash as Snapshot['cash']) ?? null,
        selfService: r.self_service === true, options: (r.options as TotemOptions) ?? old!.options, at: new Date().toISOString(),
      };
      // Outro operador pode ser de outra empresa ou filial: o catálogo guardado não vale para ele.
      if (old && old.staffId !== next.staffId) await keepCatalog(null);
      snap.current = next; setSnapshot(next);
      await kvSet('snapshot', next).catch(() => {});
      setOrders(Array.isArray(r.orders) ? r.orders as SelfOrder[] : []);
      setOnline(true); setNeedLogin(false); setProblem(''); setPhase('ready');
      return true;
    }
    if (r.error === 'invalid_session') { setOnline(true); setNeedLogin(true); if (!snap.current) setPhase('login'); return false; }
    if (r.error === 'offline' || r.error === 'server_unavailable') {
      setOnline(false);
      if (!snap.current) { setProblem('offline'); setPhase('blocked'); }
      return false;
    }
    setOnline(true); setProblem(String(r.error ?? '')); setPhase('blocked');
    return false;
  }, [keepCatalog]);

  /** Marca como enviada e já desconta do saldo guardado. */
  const markSent = useCallback(async (sale: QueuedSale, result: Row) => {
    await queuePut({ ...sale, status: 'sent', error: undefined, saleId: String(result.sale_id ?? ''), saleNumber: String(result.number ?? ''), sentAt: new Date().toISOString() });
    const current = cat.current;
    if (current) await keepCatalog({ ...current, products: current.products.map(p => {
      const sold = sale.lines.filter(l => l.product_id === p.id).reduce((s, l) => s + l.quantity, 0);
      return sold ? { ...p, stock: p.stock - sold } : p;
    }) });
  }, [keepCatalog]);

  /** Envia a fila do operador atual, uma venda por vez, na ordem em que foram feitas. */
  const flush = useCallback(async () => {
    if (flushing.current) return;
    flushing.current = true;
    try {
      for (const listed of await queueAll()) {
        if (listed.status !== 'pending' || listed.staffId !== snap.current?.staffId || sending.current.has(listed.id)) continue;
        // Relê: outra aba pode ter enviado ou retirado esta venda.
        const sale = await queueGet(listed.id);
        if (sale?.status !== 'pending') continue;
        const r = await api('/api/totem/venda', { id: sale.id, payload: sale.payload });
        if (r.ok) await markSent(sale, r);
        else if (r.retry) { if (r.error === 'invalid_session') setNeedLogin(true); else if (r.error !== 'totem_other_operator') setOnline(false); break; }
        else await queuePut({ ...sale, status: 'rejected', error: String(r.error ?? '') });
      }
    } catch {} finally { flushing.current = false; await reloadQueue(); }
  }, [markSent, reloadQueue]);

  /**
   * Guarda a venda no aparelho e só então envia. Se a internet cair no meio, ela continua na fila com o
   * mesmo número de controle, e o servidor grava uma vez só.
   */
  const sell = useCallback(async (sale: QueuedSale): Promise<{ state: 'sent' | 'queued' | 'refused'; result?: Row; error?: string }> => {
    sending.current.add(sale.id);
    try {
      await queuePut(sale);
      if (sale.offline) return { state: 'queued' };
      const r = await api('/api/totem/venda', { id: sale.id, payload: sale.payload });
      if (r.ok) { await markSent(sale, r).catch(() => {}); return { state: 'sent', result: r }; }
      if (r.retry) { if (r.error === 'invalid_session') setNeedLogin(true); else setOnline(false); return { state: 'queued' }; }
      await queueDelete(sale.id);
      return { state: 'refused', error: String(r.error ?? '') };
    } finally { sending.current.delete(sale.id); await reloadQueue(); }
  }, [markSent, reloadQueue]);

  const retry = useCallback(async (sale: QueuedSale) => { await queuePut({ ...sale, status: 'pending', error: undefined }); await flush(); }, [flush]);
  const discard = useCallback(async (id: string) => { await queueDelete(id); await reloadQueue(); }, [reloadQueue]);
  /** Ao sair, some o que permitiria vender sem login. A fila fica. */
  const forget = useCallback(async () => { snap.current = null; await kvDelete('snapshot').catch(() => {}); await kvDelete('catalog').catch(() => {}); }, []);

  useEffect(() => {
    registerTotemWorker('/totem');
    let stop = false;
    void (async () => {
      const [savedSnap, savedCat, saved] = await Promise.all([kvGet<Snapshot>('snapshot'), kvGet<Catalog>('catalog'), queueAll()]).catch(() => [undefined, undefined, []] as const);
      if (stop) return;
      if (savedSnap && savedCat) { snap.current = savedSnap; cat.current = savedCat; setSnapshot(savedSnap); setCatalog(savedCat); setPhase('ready'); }
      const limit = Date.now() - KEEP_SENT_DAYS * 86_400_000;
      for (const s of saved) if (s.status === 'sent' && Date.parse(s.sentAt ?? s.createdAt) < limit) await queueDelete(s.id).catch(() => {});
      await reloadQueue();
      const ok = await refresh(true);
      if (stop) return;
      if (ok) { await flush(); await loadCatalog(); } else setBootedOffline(true);
    })();
    return () => { stop = true; };
  }, [refresh, flush, loadCatalog, reloadQueue]);

  // Volta sozinho: tenta de novo a cada 15 s e assim que o aparelho avisa que a rede voltou.
  useEffect(() => {
    let busy = false;
    const tick = async () => {
      if (busy || document.visibilityState === 'hidden') return;
      busy = true;
      try {
        if (await refresh()) {
          await flush();
          if (Date.now() - Date.parse(cat.current?.at ?? '1970-01-01') > CATALOG_EVERY) await loadCatalog();
        }
      } finally { busy = false; }
    };
    const timer = window.setInterval(() => void tick(), 15_000);
    const wake = () => void tick();
    window.addEventListener('online', wake);
    window.addEventListener('offline', wake);
    document.addEventListener('visibilitychange', wake);
    return () => { window.clearInterval(timer); window.removeEventListener('online', wake); window.removeEventListener('offline', wake); document.removeEventListener('visibilitychange', wake); };
  }, [refresh, flush, loadCatalog]);

  return { phase, problem, snapshot, catalog, queue, orders, online, needLogin, refreshing, bootedOffline, refresh, loadCatalog, sell, flush, retry, discard, forget };
}
