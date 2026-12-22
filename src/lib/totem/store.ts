/** IndexedDB do totem: catálogo e configurações (kv) e fila de vendas (queue). */
import type { QueuedSale } from './rules';

const NAME = 'thor-totem';
let opening: Promise<IDBDatabase> | null = null;

function open() {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('kv');
      request.result.createObjectStore('queue', { keyPath: 'id' });
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onclose = () => { opening = null; };
      db.onversionchange = () => { db.close(); opening = null; };
      resolve(db);
    };
    request.onerror = () => { opening = null; reject(request.error); };
  });
  return opening;
}

/** Só resolve quando o dado está gravado de verdade (fim da transação), não quando o pedido foi aceito. */
async function run<T>(store: 'kv' | 'queue', mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>) {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(store, mode, { durability: 'strict' });
    const request = work(tx.objectStore(store));
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = tx.onerror = () => reject(tx.error ?? request.error);
  });
}

export const kvGet = <T>(key: string) => run<T | undefined>('kv', 'readonly', s => s.get(key));
export const kvSet = (key: string, value: unknown) => run('kv', 'readwrite', s => s.put(value, key));
export const kvDelete = (key: string) => run('kv', 'readwrite', s => s.delete(key));
export const queueAll = () => run<QueuedSale[]>('queue', 'readonly', s => s.getAll()).then(rows => rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
export const queueGet = (id: string) => run<QueuedSale | undefined>('queue', 'readonly', s => s.get(id));
export const queuePut = (sale: QueuedSale) => run('queue', 'readwrite', s => s.put(sale));
export const queueDelete = (id: string) => run('queue', 'readwrite', s => s.delete(id));

/** crypto.randomUUID só existe em endereço seguro (https ou localhost), que o PWA já exige. */
export const newId = () => crypto.randomUUID();

/** Registra o service worker do escopo. Em desenvolvimento fica desligado para não guardar código velho. */
export function registerTotemWorker(scope: string) {
  if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
  void navigator.serviceWorker.register('/totem-sw.js', { scope, updateViaCache: 'none' }).catch(() => {});
  void navigator.storage?.persist?.().catch(() => false);
}

export type ApiResult = { ok?: boolean; error?: string; retry?: boolean; [key: string]: unknown };
/** Chamada às rotas do totem. Sem resposta em 20 s ou sem internet, devolve `offline`. */
export async function api(path: string, body?: unknown, timeout = 20000): Promise<ApiResult> {
  try {
    const response = await fetch(path, {
      method: body === undefined ? 'GET' : 'POST', cache: 'no-store', signal: AbortSignal.timeout(timeout),
      ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    });
    const data = await response.json().catch(() => null) as ApiResult | null;
    return data ?? { ok: false, error: 'offline', retry: true };
  } catch {
    return { ok: false, error: 'offline', retry: true };
  }
}
