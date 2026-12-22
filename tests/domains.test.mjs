import test from 'node:test';
import assert from 'node:assert/strict';
import { platformAddress } from '../src/lib/tenant/address.ts';
import { BATCH, syncDomains } from '../src/lib/vercel-domains.ts';

test('endereço muda de formato só na Vercel', () => {
  assert.equal(platformAddress('loja', 'empresa.com.br'), 'loja.empresa.com.br');
  assert.equal(platformAddress('loja', 'thorpdv.vercel.app'), 'loja-thorpdv.vercel.app');
  assert.equal(platformAddress('loja', ''), '');
});

/** Vercel de mentira: `project` são os endereços do projeto, `taken` os de outros. */
function fake({ project = {}, taken = [], misconfigured = [], status = 200 } = {}) {
  const calls = [];
  const reply = (code, data) => ({ status: code, json: async () => data });
  const fetcher = async (url, init) => {
    const path = url.pathname; const name = decodeURIComponent(path.split('/domains/')[1] ?? '').replace(/\/(config|verify)$/, '');
    calls.push(`${init.method} ${path}`);
    if (status !== 200) return reply(status, { error: { message: 'x' } });
    if (path.endsWith('/config')) return reply(200, { misconfigured: misconfigured.includes(name), recommendedIPv4: [{ rank: 2, value: ['9.9.9.9'] }, { rank: 1, value: ['1.2.3.4'] }], recommendedCNAME: [{ rank: 1, value: 'abc.vercel-dns-017.com.' }] });
    if (path.endsWith('/verify')) return reply(400, { error: { message: 'pendente' } });
    if (init.method === 'POST') {
      const wanted = JSON.parse(init.body).name;
      if (taken.includes(wanted) || project[wanted]) return reply(409, { error: { message: 'em uso' } });
      project[wanted] = { verified: true, apexName: wanted.split('.').slice(-3).join('.') };
      return reply(200, project[wanted]);
    }
    return project[name] ? reply(200, project[name]) : reply(404, {});
  };
  return { calls, config: { token: 't', team: 'team_1', project: 'p', fetcher } };
}
const by = (r, name) => r.domains.find(d => d.name === name);

test('cadastra só o que falta e não repete', async () => {
  const f = fake({ project: { 'a-thorpdv.vercel.app': { verified: true } } });
  const names = ['a-thorpdv.vercel.app', 'b-thorpdv.vercel.app', '', 'b-thorpdv.vercel.app'];
  const r = await syncDomains(f.config, names, true);
  assert.deepEqual(r.domains.map(d => d.state), ['active', 'active']);
  assert.equal(f.calls.filter(c => c === 'POST /v10/projects/p/domains').length, 1);
});
test('consultar não cadastra', async () => {
  const f = fake();
  const r = await syncDomains(f.config, ['a.empresa.com.br'], false);
  assert.equal(r.domains[0].state, 'missing');
  assert.equal(r.remaining, 1);
  assert.ok(f.calls.every(c => c.startsWith('GET')));
});
test('informa o DNS que falta: A no domínio, CNAME no subdomínio', async () => {
  const f = fake({ misconfigured: ['empresa.com.br', 'a.empresa.com.br'] });
  const r = await syncDomains(f.config, ['empresa.com.br', 'a.empresa.com.br'], true);
  assert.deepEqual(by(r, 'empresa.com.br').records, [{ type: 'A', name: 'empresa.com.br', value: '1.2.3.4' }]);
  assert.deepEqual(by(r, 'a.empresa.com.br').records, [{ type: 'CNAME', name: 'a.empresa.com.br', value: 'abc.vercel-dns-017.com' }]);
});
test('posse pendente, endereço de outro projeto e token recusado', async () => {
  const txt = [{ type: 'TXT', domain: '_vercel.x.com.br', value: 'vc=1', reason: 'r' }];
  const f = fake({ project: { 'x.com.br': { verified: false, verification: txt } }, taken: ['y-thorpdv.vercel.app'] });
  const r = await syncDomains(f.config, ['x.com.br', 'y-thorpdv.vercel.app'], true);
  assert.equal(by(r, 'x.com.br').state, 'verify');
  assert.equal(by(r, 'x.com.br').records[0].name, '_vercel.x.com.br');
  assert.equal(by(r, 'y-thorpdv.vercel.app').state, 'taken');
  const denied = await syncDomains(fake({ status: 403 }).config, ['a.com.br'], true);
  assert.equal(denied.domains[0].state, 'error');
  assert.match(denied.domains[0].detail, /sem permissão|não tem permissão/);
  const reply = body => ({ token: 't', project: 'p', fetcher: async () => new Response(JSON.stringify(body), { status: 403 }) });
  const bad = await syncDomains(reply({ error: { code: 'forbidden', message: 'Not authorized', invalidToken: true } }), ['a.com.br'], true);
  assert.match(bad.domains[0].detail, /não é um token válido/);
});
test('muitas bases vão em lotes', async () => {
  const names = Array.from({ length: BATCH + 5 }, (_, i) => `b${i}-thorpdv.vercel.app`);
  const f = fake();
  assert.equal((await syncDomains(f.config, names, true)).remaining, 5);
  const second = await syncDomains(f.config, names, true);
  assert.equal(second.remaining, 0);
  assert.ok(second.domains.every(d => d.state === 'active'));
});
