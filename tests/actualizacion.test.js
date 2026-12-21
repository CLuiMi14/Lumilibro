/* Prueba del aviso de actualización. Ejecutar: node tests/actualizacion.test.js */
const assert = require('assert');
const fs = require('fs'), path = require('path');
const A = require('../actualizacion.js');

function ev() { const m = {}; return { addEventListener: (t, f) => (m[t] = m[t] || []).push(f), emit: (t, x) => (m[t] || []).forEach(f => f(x)) }; }
function entorno(opt) {
  opt = opt || {};
  const sw = Object.assign(ev(), { controller: opt.controller ? {} : null });
  const reg = Object.assign(ev(), { waiting: opt.waiting ? { posted: [], postMessage(m) { this.posted.push(m); } } : null, installing: null, updates: 0, update() { this.updates++; return Promise.resolve(); } });
  sw.getRegistration = () => Promise.resolve(opt.sinReg ? undefined : reg);
  const body = { kids: [], appendChild(e) { this.kids.push(e); } };
  const doc = Object.assign(ev(), { body, visibilityState: 'visible', createElement: () => ({ style: {}, setAttribute() {} }) });
  const cola = [];
  const env = { nav: { serviceWorker: sw }, doc, win: ev(), reloads: 0, reload() { env.reloads++; }, setTimeout: (f, ms) => cola.push({ f, ms }), setInterval: () => {} };
  return { env, sw, reg, doc, cola, boton: () => body.kids[0] };
}
const tick = () => new Promise(r => setImmediate(r));

(async () => {
  // 1. Primera instalación: no hay aviso
  let t = entorno({ controller: false }); A.iniciar(t.env); await tick();
  t.sw.emit('controllerchange');
  assert.strictEqual(t.boton(), undefined, 'primera instalación no avisa');
  // 1b. después de esa primera toma de control, una versión nueva sí avisa
  t.sw.emit('controllerchange');
  assert.ok(t.boton(), 'versión nueva tras la primera avisa');

  // 2. Había versión y toma el control una nueva: aviso con el texto exacto
  t = entorno({ controller: true }); A.iniciar(t.env); await tick();
  assert.strictEqual(t.boton(), undefined, 'sin cambios no hay aviso');
  t.sw.emit('controllerchange');
  assert.ok(t.boton());
  assert.strictEqual(t.boton().textContent.replace('↻ ', ''), 'Hay una actualización, tocar para actualizar');
  assert.strictEqual(t.doc.body.kids.length, 1);
  t.sw.emit('controllerchange'); assert.strictEqual(t.doc.body.kids.length, 1, 'un solo aviso');

  // 3. updatefound -> installed con controlador: avisa; sin controlador: no
  t = entorno({ controller: true }); A.iniciar(t.env); await tick();
  const nw = ev(); nw.state = 'installing'; t.reg.installing = nw; t.reg.emit('updatefound');
  nw.state = 'installed'; nw.emit('statechange');
  assert.ok(t.boton(), 'installed con controlador avisa');
  t = entorno({ controller: false }); A.iniciar(t.env); await tick();
  const n2 = ev(); n2.state = 'installing'; t.reg.installing = n2; t.reg.emit('updatefound');
  n2.state = 'installed'; n2.emit('statechange');
  assert.strictEqual(t.boton(), undefined, 'installed sin controlador no avisa');

  // 4. Versión ya esperando al abrir
  t = entorno({ controller: true, waiting: true }); A.iniciar(t.env); await tick();
  assert.ok(t.boton(), 'waiting al abrir avisa');
  // tocar: pide activar y recarga al cambiar el control
  t.boton().onclick();
  assert.deepStrictEqual(t.reg.waiting.posted, [{ type: 'SKIP_WAITING' }]);
  assert.strictEqual(t.env.reloads, 0);
  t.sw.emit('controllerchange'); assert.strictEqual(t.env.reloads, 1);
  assert.ok(t.cola.some(c => c.ms === 3000), 'respaldo por si no llega controllerchange');
  assert.ok(/Actualizando/.test(t.boton().textContent));
  t.boton().onclick(); assert.strictEqual(t.env.reloads, 1, 'doble toque no repite');

  // 5. Tocar cuando la versión nueva ya está activa: recarga directo
  t = entorno({ controller: true }); A.iniciar(t.env); await tick();
  t.sw.emit('controllerchange'); t.boton().onclick();
  assert.strictEqual(t.env.reloads, 1);

  // 6. Revisión periódica: al volver a la app y al recuperar internet
  t = entorno({ controller: true }); A.iniciar(t.env); await tick();
  t.doc.emit('visibilitychange'); t.env.win.emit('online');
  assert.strictEqual(t.reg.updates, 2);

  // 7. Sin service worker o sin registro: no falla
  assert.strictEqual(A.iniciar({ nav: {}, doc: {} }), null);
  t = entorno({ controller: true, sinReg: true }); A.iniciar(t.env); await tick();
  assert.strictEqual(t.boton(), undefined);

  // 8. El archivo nunca toca datos ni cachés
  const src = fs.readFileSync(path.join(__dirname, '..', 'actualizacion.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/localStorage|sessionStorage|indexedDB|caches\.|unregister|\.delete\(/.test(src), 'no toca datos ni cachés');
  console.log('actualizacion: todas las pruebas OK');
})().catch(e => { console.error(e); process.exit(1); });
