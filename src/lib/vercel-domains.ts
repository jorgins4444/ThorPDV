/**
 * Cadastro dos endereços das bases no projeto da Vercel, pela API dela. Só roda no servidor.
 * Precisa de THOR_VERCEL_TOKEN; THOR_VERCEL_TEAM (id team_... ou nome) e THOR_VERCEL_PROJECT são opcionais.
 * Sem o token nada é chamado: o cadastro continua manual.
 */
export type DomainRecord = { type: string; name: string; value: string };
/** active: no ar | dns: falta apontar | verify: falta provar a posse | taken: em outro projeto | missing: não cadastrado */
export type DomainState = 'active' | 'dns' | 'verify' | 'taken' | 'missing' | 'error';
export type DomainStatus = { name: string; state: DomainState; records: DomainRecord[]; detail?: string };
export type VercelConfig = { token: string; team?: string; project: string; fetcher?: typeof fetch };
type Row = Record<string, unknown>;

/** Até 100 cadastros por minuto na Vercel; o resto fica para a próxima rodada. */
export const BATCH = 40;
const PARALLEL = 5;

export function vercelConfig(): VercelConfig | null {
  const token = process.env.THOR_VERCEL_TOKEN?.trim();
  if (!token) return null;
  return { token, team: process.env.THOR_VERCEL_TEAM?.trim() || undefined, project: process.env.THOR_VERCEL_PROJECT?.trim() || process.env.VERCEL_PROJECT_ID || 'thorpdv' };
}

async function api(config: VercelConfig, path: string, body?: Row) {
  const url = new URL(`https://api.vercel.com${path}`);
  if (config.team) url.searchParams.set(config.team.startsWith('team_') ? 'teamId' : 'slug', config.team);
  try {
    const response = await (config.fetcher ?? fetch)(url, {
      method: body ? 'POST' : 'GET', cache: 'no-store', signal: AbortSignal.timeout(10_000),
      headers: { authorization: `Bearer ${config.token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const data = await response.json().catch(() => ({})) as Row;
    const error = data.error as Row | undefined;
    return { status: response.status, data, message: String(error?.message ?? ''), invalidToken: response.status === 401 || error?.invalidToken === true };
  } catch { return { status: 0, data: {} as Row, message: 'A Vercel não respondeu.' }; }
}

const projectPath = (config: VercelConfig, version: string) => `/${version}/projects/${encodeURIComponent(config.project)}/domains`;
const failure = (name: string, r: { status: number; message: string; invalidToken?: boolean }): DomainStatus => ({
  name, state: 'error', records: [],
  detail: r.invalidToken ? 'A Vercel recusou o token: o valor de THOR_VERCEL_TOKEN não é um token válido. Cole-o de novo na Vercel e faça um novo deploy.'
    : r.status === 403 ? `A Vercel recusou o token: ele é válido, mas não tem permissão para este projeto ou time.${r.message ? ` Resposta: ${r.message}` : ''}`
    : r.status === 429 ? 'Limite de chamadas da Vercel atingido. Tente de novo em um minuto.'
    : r.status === 404 ? 'Projeto não encontrado na Vercel. Confira THOR_VERCEL_PROJECT e THOR_VERCEL_TEAM.'
    : r.message || `Erro ${r.status} na Vercel.`,
});
const best = (value: unknown) => {
  const first = (Array.isArray(value) ? value as Row[] : []).sort((a, b) => Number(a.rank) - Number(b.rank))[0]?.value;
  return String((Array.isArray(first) ? first[0] : first) ?? '').replace(/\.$/, '');
};

async function check(config: VercelConfig, name: string): Promise<DomainStatus> {
  const found = await api(config, `${projectPath(config, 'v9')}/${encodeURIComponent(name)}`);
  if (found.status === 404) return { name, state: 'missing', records: [] };
  if (found.status !== 200) return failure(name, found);
  if (found.data.verified === false) {
    const verified = await api(config, `${projectPath(config, 'v9')}/${encodeURIComponent(name)}/verify`, {});
    if (verified.status !== 200 || verified.data.verified === false) return {
      name, state: 'verify', records: ((found.data.verification as Row[] | undefined) ?? []).map(v => ({ type: String(v.type), name: String(v.domain), value: String(v.value) })),
    };
  }
  if (name.endsWith('.vercel.app')) return { name, state: 'active', records: [] };
  const dns = await api(config, `/v6/domains/${encodeURIComponent(name)}/config`);
  if (dns.status !== 200) return failure(name, dns);
  if (dns.data.misconfigured !== true) return { name, state: 'active', records: [] };
  const apex = found.data.apexName === name;
  return { name, state: 'dns', records: [apex
    ? { type: 'A', name, value: best(dns.data.recommendedIPv4) || '76.76.21.21' }
    : { type: 'CNAME', name, value: best(dns.data.recommendedCNAME) || 'cname.vercel-dns.com' }] };
}

async function add(config: VercelConfig, name: string): Promise<DomainStatus> {
  const added = await api(config, projectPath(config, 'v10'), { name });
  if (added.status !== 200 && added.status !== 409) return failure(name, added);
  const status = await check(config, name);
  // 409 e fora deste projeto: o endereço é de outro projeto ou de outra conta.
  return status.state === 'missing' ? { name, state: 'taken', records: [], detail: 'Este endereço já é usado em outro projeto da Vercel.' } : status;
}

async function each<T, R>(items: T[], run: (item: T) => Promise<R>) {
  const out: R[] = new Array(items.length); let next = 0;
  await Promise.all(Array.from({ length: Math.min(PARALLEL, items.length) }, async () => { while (next < items.length) { const i = next++; out[i] = await run(items[i]); } }));
  return out;
}

/** Situação de cada endereço; com `activate`, cadastra na Vercel os que faltam (até BATCH por vez). */
export async function syncDomains(config: VercelConfig, names: string[], activate: boolean) {
  const unique = [...new Set(names.filter(Boolean))];
  const statuses = await each(unique, name => check(config, name));
  const missing = statuses.filter(s => s.state === 'missing').map(s => s.name);
  if (!activate || !missing.length) return { domains: statuses, remaining: activate ? 0 : missing.length };
  const added = new Map((await each(missing.slice(0, BATCH), name => add(config, name))).map(s => [s.name, s]));
  return { domains: statuses.map(s => added.get(s.name) ?? s), remaining: Math.max(missing.length - BATCH, 0) };
}
