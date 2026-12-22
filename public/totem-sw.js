/*
 * Service worker do totem (/totem) e do autoatendimento (/autoatendimento).
 * Cada um registra este arquivo com o próprio escopo e tem os próprios caches.
 *
 * - Página: sempre da internet; sem conexão (ou demorando mais de 6 s), a última que funcionou.
 * - Scripts e estilos: guardados junto com a página que os usa, para nunca misturar versões.
 * - Fotos de produtos: guardadas conforme aparecem, com limite.
 * - Dados e vendas (/api): nunca passam por aqui. Quem guarda é a tela, no IndexedDB.
 */
const SCOPE = new URL(self.registration.scope).pathname.replace(/\/$/, '');
const SHELL = `thor${SCOPE}:pagina`;
const PHOTOS = `thor${SCOPE}:fotos`;
const PHOTO_LIMIT = 1500;
const PHOTO_PATH = '/api/totem/foto';

self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil(fetch(SCOPE, { credentials: 'same-origin' }).then(saveShell).catch(() => {}));
});
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

/** Guarda a página e tudo o que ela carrega. Só troca a versão guardada quando a nova está completa. */
async function saveShell(response) {
  // Redirecionada (ex.: login) ou com erro não serve como página do totem.
  if (!response.ok || response.redirected || new URL(response.url).pathname.replace(/\/$/, '') !== SCOPE) return;
  const html = await response.clone().text();
  const assets = new Set([`${SCOPE}.webmanifest`]);
  for (const match of html.matchAll(/\/_next\/static\/[^"'\\\s<>)]+/g)) assets.add(match[0].replace(/&amp;/g, '&'));
  for (const match of html.matchAll(/["'](\/(?:icons\/)?[\w-]+\.(?:js|png|webp))["'\\]/g)) assets.add(match[1]);
  const cache = await caches.open(SHELL);
  await Promise.all([...assets].map(async path => {
    if (path.startsWith('/_next/static/') && await cache.match(path)) return;
    const asset = await fetch(path);
    if (!asset.ok) throw new Error(`asset ${path}`);
    await cache.put(path, asset);
  }));
  await cache.put(SCOPE, response);
  for (const request of await cache.keys()) {
    const url = new URL(request.url);
    if (url.pathname !== SCOPE && !assets.has(url.pathname + url.search)) await cache.delete(request);
  }
}

async function page(event) {
  const cache = await caches.open(SHELL);
  const saved = await cache.match(SCOPE);
  const network = fetch(event.request);
  event.waitUntil(network.then(r => r.type === 'opaqueredirect' ? null : saveShell(r.clone())).catch(() => {}));
  if (!saved) return network;
  const slow = new Promise(resolve => setTimeout(() => resolve(null), 6000));
  try {
    const response = await Promise.race([network, slow]);
    return response && response.status < 500 ? response : saved;
  } catch {
    return saved;
  }
}

async function asset(request) {
  const cache = await caches.open(SHELL);
  const saved = await cache.match(request);
  return saved || fetch(request);
}

async function photo(event) {
  const cache = await caches.open(PHOTOS);
  const saved = await cache.match(event.request);
  if (saved) return saved;
  const response = await fetch(event.request);
  // Foto de outro site chega "opaca": dá para mostrar, não para ler.
  if (response.ok || response.type === 'opaque') {
    event.waitUntil(cache.put(event.request, response.clone()).then(async () => {
      const keys = await cache.keys();
      await Promise.all(keys.slice(0, Math.max(keys.length - PHOTO_LIMIT, 0)).map(key => cache.delete(key)));
    }).catch(() => {}));
  }
  return response;
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const own = url.origin === self.location.origin;
  if (request.mode === 'navigate') {
    if (own && url.pathname.replace(/\/$/, '') === SCOPE) event.respondWith(page(event));
  } else if (request.destination === 'image' && (!own || url.pathname === PHOTO_PATH)) {
    event.respondWith(photo(event));
  } else if (own && !url.pathname.startsWith('/api/') && !url.searchParams.has('_rsc')) {
    event.respondWith(asset(request));
  }
});
