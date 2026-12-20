const assert = require('assert'); const G = require('../guardar.js');
const blob = { type: 'application/json' };
function mk(over) { const log = [];
  const env = Object.assign({ log, setTimeout: (f) => 0, URL: { createObjectURL: () => 'u', revokeObjectURL() {} },
    document: { createElement: () => ({ click() { log.push('dl'); }, remove() {} }), body: { appendChild() {} } },
    navigator: {}, File: function (p, n, o) { this.name = n; this.type = o.type; } }, over); return env; }
(async () => {
  // PC: carpeta
  let e = mk({ showSaveFilePicker: async (o) => { e.log.push('pick:' + o.suggestedName); return { createWritable: async () => ({ write: async () => {}, close: async () => { e.log.push('closed'); } }) }; } });
  assert.strictEqual(await G.guardar(blob, 'a.json', {}, e), 'carpeta'); assert.deepStrictEqual(e.log, ['pick:a.json', 'closed']);
  // PC: cancela
  e = mk({ showSaveFilePicker: async () => { const x = new Error('x'); x.name = 'AbortError'; throw x; } });
  assert.strictEqual(await G.guardar(blob, 'a.json', {}, e), 'cancelado'); assert.ok(!e.log.includes('dl'));
  // PC: picker falla (sin gesto) -> descarga
  e = mk({ showSaveFilePicker: async () => { const x = new Error('x'); x.name = 'SecurityError'; throw x; } });
  assert.strictEqual(await G.guardar(blob, 'a.json', {}, e), 'descarga');
  // Celular: json aceptado
  e = mk({ navigator: { canShare: (d) => d.files[0].type === 'application/json', share: async (d) => { e.log.push('share:' + d.files[0].type); } } });
  assert.strictEqual(await G.guardar(blob, 'a.json', {}, e), 'compartido'); assert.deepStrictEqual(e.log, ['share:application/json']);
  // Celular: json rechazado, text/plain aceptado
  e = mk({ navigator: { canShare: (d) => d.files[0].type === 'text/plain', share: async (d) => { e.log.push('share:' + d.files[0].type + ':' + d.files[0].name); } } });
  assert.strictEqual(await G.guardar(blob, 'a.json', {}, e), 'compartido'); assert.deepStrictEqual(e.log, ['share:text/plain:a.json']);
  // Celular: solo .txt aceptado
  e = mk({ navigator: { canShare: (d) => /\.txt$/.test(d.files[0].name), share: async (d) => { e.log.push('share:' + d.files[0].name); } } });
  assert.strictEqual(await G.guardar(blob, 'a-2026.json', {}, e), 'compartido'); assert.deepStrictEqual(e.log, ['share:a-2026.txt']);
  // Celular: nada aceptado -> descarga
  e = mk({ navigator: { canShare: () => false, share: async () => {} } });
  assert.strictEqual(await G.guardar(blob, 'a.json', {}, e), 'descarga');
  // Celular: cancela menú
  e = mk({ navigator: { canShare: () => true, share: async () => { const x = new Error('c'); x.name = 'AbortError'; throw x; } } });
  assert.strictEqual(await G.guardar(blob, 'a.json', {}, e), 'cancelado');
  // Celular: share falla por gesto -> descarga
  e = mk({ navigator: { canShare: () => true, share: async () => { const x = new Error('n'); x.name = 'NotAllowedError'; throw x; } } });
  assert.strictEqual(await G.guardar(blob, 'a.json', {}, e), 'descarga');
  // Sin nada -> descarga
  e = mk({}); assert.strictEqual(await G.guardar(blob, 'a.json', {}, e), 'descarga');
  // No json (pdf) en PC con picker -> no usa picker json, descarga
  e = mk({ showSaveFilePicker: async () => { throw new Error('no'); } });
  assert.strictEqual(await G.guardar({ type: 'application/pdf' }, 'a.pdf', {}, e), 'descarga');
  console.log('guardar.test.js OK');
})().catch(x => { console.error(x); process.exit(1); });
