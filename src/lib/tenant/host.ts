/**
 * Base de cliente pelo endereço acessado (subdomínio do domínio principal),
 * ou loja do Varejo Digital (slug da loja ou domínio próprio).
 * A regra fica no banco (public.tenant_resolve_host); aqui só há o tipo,
 * os nomes dos cabeçalhos e um cache curto por endereço.
 */

export type HostTenant =
  | { kind: 'tenant'; subdomain: string; name: string }
  | { kind: 'store'; slug: string; name: string }
  | { kind: 'unknown'; subdomain?: string }
  | { kind: 'main' }
  | { kind: 'none' };

/** Cabeçalhos que o proxy grava na requisição. Valores vindos do navegador são sempre descartados. */
export const TENANT_NAME_HEADER = 'x-thor-tenant-name';
export const TENANT_SUBDOMAIN_HEADER = 'x-thor-tenant-subdomain';

export function parseHostTenant(data: unknown): HostTenant {
  const value = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  if (value.kind === 'tenant' && typeof value.subdomain === 'string' && typeof value.name === 'string') {
    return { kind: 'tenant', subdomain: value.subdomain, name: value.name };
  }
  if (value.kind === 'store' && typeof value.slug === 'string' && /^[a-z0-9-]{1,63}$/.test(value.slug)) {
    return { kind: 'store', slug: value.slug, name: typeof value.name === 'string' ? value.name : '' };
  }
  if (value.kind === 'unknown') return { kind: 'unknown', subdomain: typeof value.subdomain === 'string' ? value.subdomain : undefined };
  if (value.kind === 'main') return { kind: 'main' };
  return { kind: 'none' };
}

/** "Loja Exemplo" -> cabeçalho seguro (HTTP só aceita ASCII; o nome vai codificado). */
export function encodeHeaderValue(value: string) {
  return encodeURIComponent(value);
}

export function decodeHeaderValue(value: string | null) {
  if (!value) return null;
  try { return decodeURIComponent(value); } catch { return null; }
}

type CacheEntry = { value: HostTenant; expires: number };
const cache = new Map<string, CacheEntry>();
const TTL_MS = 60_000;
const MAX_ENTRIES = 500;

/** Resolve com cache de 60 s por endereço. Em erro (ex.: migration não aplicada), trata como endereço comum. */
export async function resolveHostTenant(host: string, fetcher: (host: string) => Promise<unknown>): Promise<HostTenant> {
  const key = host.toLowerCase();
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && hit.expires > now) return hit.value;
  let value: HostTenant;
  try { value = parseHostTenant(await fetcher(key)); } catch { value = { kind: 'none' }; }
  if (cache.size >= MAX_ENTRIES) cache.clear();
  cache.set(key, { value, expires: now + TTL_MS });
  return value;
}
