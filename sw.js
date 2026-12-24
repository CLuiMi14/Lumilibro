// Lumilibro: funciona sin conexión. Sube VERSION cada vez que cambies archivos.
const VERSION = 'lumilibro-v12';
const FILES = ['./', 'index.html', 'styles.css', 'app.js', 'guardar.js', 'mantenimiento.js','actualizacion.js','luilab-firma.js', 'mant-config.js', 'docs.js', 'store.js', 'backup.js', 'lock.js', 'manifest.webmanifest', 'icon.svg?v=4', 'icon-192.png?v=4', 'icon-512.png?v=4', 'icon-maskable-512.png?v=4',
  'lib/pdf.min.mjs', 'lib/pdf.worker.min.mjs', 'lib/mammoth.browser.min.js', 'lib/jszip.min.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('lumilibro-') && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('lumilibro', 1);
    r.onupgradeneeded = () => { const d = r.result; for (const n of ['files', 'lib', 'meta', 'inbox']) if (!d.objectStoreNames.contains(n)) d.createObjectStore(n, { keyPath: n === 'inbox' ? 'k' : 'id' }); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function saveShared(files) {
  const d = await idb();
  await new Promise((res, rej) => {
    const t = d.transaction('inbox', 'readwrite'); const st = t.objectStore('inbox');
    files.forEach((f, i) => st.put({ k: Date.now() + '-' + i, name: f.name, blob: f }));
    t.oncomplete = res; t.onerror = () => rej(t.error);
  });
}
const _alBuscar = e => {
  const req = e.request, url = new URL(req.url);
  if (req.method === 'POST' && url.pathname.endsWith('/share-target')) {
    e.respondWith((async () => {
      try { const fd = await req.formData(); await saveShared(fd.getAll('file').filter(f => f && f.name)); } catch (err) {}
      return Response.redirect(new URL('./?shared=1', self.registration.scope).href, 303);
    })());
    return;
  }
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(c0 => c0.match(req, { ignoreSearch: true })).then(hit => hit || fetch(req).then(r => {
    if (r && r.ok) { const c = r.clone(); caches.open(VERSION).then(ch => ch.put(req, c)); }
    return r;
  }).catch(() => req.mode === 'navigate' ? caches.match('index.html') : Response.error())));
};
self.addEventListener('fetch', e => { if (e.request.mode === 'navigate') e.waitUntil(ensure().catch(() => {})); _alBuscar(e); });

// Autorreparación: si el navegador borró archivos guardados, se bajan de nuevo al abrir la app con internet.
async function ensure(){const c=await caches.open(VERSION);const falta=[];for(const u of FILES)if(!(await c.match(u)))falta.push(u);await Promise.allSettled(falta.map(u=>c.add(new Request(u,{cache:'reload'}))))}
// Aviso de actualización: permite activar de inmediato una versión nueva que esté esperando.
self.addEventListener('message',e=>{if(e.data&&e.data.type==='SKIP_WAITING')self.skipWaiting()});
