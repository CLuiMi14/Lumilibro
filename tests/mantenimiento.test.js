/* Prueba: el mantenimiento solo toca lo de ESTA app. Ejecutar: node tests/mantenimiento.test.js */
const assert = require('assert');
const M = require('../mantenimiento.js');
const C = require('../mant-config.js');

// Claves y cachés de TODAS las demás apps del mismo sitio (cluimi14.github.io).
const OTRAS_CLAVES = ['ayunova:data', 'ayunova:premios', 'calorias:data', 'calorias:pin', 'cambiodelado:data', 'gantt_v1', 'gantt_ui_v1',
  'flujograma-actual', 'informe_hogar_v1', 'informe_hogar_pin', 'lumilibro:pin', 'lumilibro:cfg', 'rutina_v2', 'rutina_prev', 'cl_gasto_v1',
  'misgastos.v1', 'misgastos.pin', 'pautea_v1', 'sosiegate_v1', 'idiomas_proto_v2', 'capy_pin'];
const OTROS_CACHES = ['ayunova-v1', 'calorias-v1', 'cambiodelado-v1', 'cartagantt-v1', 'flujograma-v1', 'informe-al-hogar-v1', 'lumilibro-v1',
  'mi-rutina-v1', 'misgastos-v1', 'pautea-v1', 'sosiegate-v1', 'capylearn-v1'];
const COMPARTIDAS = ['cl_medidas_v1', 'cl_medidas_v1_apps', 'cl_medidas_v1_antes_ayunova'];

const propias = (C.keys || []).concat((C.prefixes || []).map(p => p + 'x'));
const ajenas = OTRAS_CLAVES.filter(k => !propias.includes(k) && !(C.keys || []).includes(k) && !(C.prefixes || []).some(p => k.startsWith(p)));
const cachePropio = C.cache + 'v9';
const ajenos = OTROS_CACHES.filter(c => !c.startsWith(C.cache));

function entorno(opt) {
  opt = opt || {};
  const store = new Map();
  [].concat(propias, ajenas, COMPARTIDAS).forEach(k => store.set(k, '1'));
  (C.keep || []).forEach(k => store.set(k, '1'));
  const ls = { get length() { return store.size; }, key: i => [...store.keys()][i], removeItem: k => store.delete(k), getItem: k => store.get(k) || null, setItem: (k, v) => store.set(k, v) };
  const cach = new Map([[cachePropio, ['https://x/a.js', 'https://x/img.png']]].concat(ajenos.map(n => [n, ['https://x/z.js']])));
  const caches = { keys: async () => [...cach.keys()], open: async n => ({ keys: async () => cach.get(n).map(u => ({ url: u })) }), delete: async n => cach.delete(n) };
  const log = { fetched: [], dbs: [], unreg: 0 };
  const env = {
    ls, caches, store, cach, log,
    indexedDB: { deleteDatabase: n => { log.dbs.push(n); const q = {}; setTimeout(() => q.onsuccess && q.onsuccess(), 0); return q; } },
    nav: { onLine: opt.offline ? false : true, serviceWorker: { getRegistration: async () => ({ unregister: async () => { log.unreg++; return true; } }) } },
    loc: { href: 'https://x/app/' },
    fetch: async u => { log.fetched.push(u); if (opt.sinRed) throw new Error('red'); return { ok: true }; }
  };
  return env;
}

(async () => {
  // 1) Borrar datos: solo lo propio.
  let e = entorno();
  await M.borrar(C, e, false);
  propias.forEach(k => assert(!e.store.has(k), 'debía borrarse ' + k));
  ajenas.concat(COMPARTIDAS, C.keep || []).forEach(k => assert(e.store.has(k), 'NO debía borrarse ' + k));
  (C.idb || []).forEach(n => assert(e.log.dbs.includes(n)));
  assert.strictEqual(e.log.dbs.length, (C.idb || []).length);
  assert.strictEqual(e.cach.size, ajenos.length + 1, 'borrar datos no toca cachés');

  // 2) Con medidas compartidas: se van cl_medidas*, nada de otras apps.
  e = entorno();
  await M.borrar(C, e, true);
  COMPARTIDAS.forEach(k => assert(!e.store.has(k)));
  ajenas.forEach(k => assert(e.store.has(k), 'NO debía borrarse ' + k));

  // 3) Actualizar: solo cachés propios, desregistra su SW y no toca datos.
  e = entorno();
  const antes = [...e.store.keys()].join();
  const r = await M.actualizar(C, e);
  assert(r.ok);
  assert(!e.cach.has(cachePropio));
  ajenos.forEach(n => assert(e.cach.has(n), 'NO debía borrarse el caché ' + n));
  assert.strictEqual([...e.store.keys()].join(), antes, 'actualizar no toca datos');
  assert.strictEqual(e.log.dbs.length, 0);
  assert.strictEqual(e.log.unreg, 1);
  assert(!e.log.fetched.some(u => /png$/.test(u)), 'no vuelve a bajar imágenes');

  // 4) Sin internet o sin respuesta: no borra nada.
  for (const o of [{ offline: true }, { sinRed: true }]) {
    e = entorno(o);
    const x = await M.actualizar(C, e);
    assert(!x.ok); assert(e.cach.has(cachePropio)); assert.strictEqual(e.log.unreg, 0);
  }
  console.log('OK mantenimiento (' + C.label + '): ' + propias.length + ' claves propias, ' + ajenas.length + ' ajenas intactas');
})().catch(err => { console.error(err); process.exit(1); });
