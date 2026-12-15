// Respaldo completo, validación de marcas y almacenamiento persistente.
import * as store from './store.js';

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const str = (v, n = 20000) => typeof v === 'string' ? v.slice(0, n) : '';
const num = v => Number.isFinite(v) ? v : 0;
const pos = p => {
  if (typeof p === 'number') return Number.isFinite(p) ? p : 0;
  if (p && typeof p === 'object') return { s: num(p.s), o: num(p.o) };
  return 0;
};

// Limpia una lista de marcas importadas: descarta lo que no tenga la forma esperada.
export function cleanMarks(d) {
  const arr = a => Array.isArray(a) ? a.slice(0, 5000) : [];
  const withId = x => x && typeof x === 'object' && ID.test(String(x.id || ''));
  const out = { bm: [], hl: [], notes: [], quotes: [], ink: {} };
  out.bm = arr(d.bm).map(pos);
  out.hl = arr(d.hl).filter(withId).map(x => {
    const o = { id: String(x.id), t: str(x.t, 2000) };
    if (x.p != null) { o.p = num(x.p); o.r = (Array.isArray(x.r) ? x.r : []).slice(0, 200).map(r => [0, 1, 2, 3].map(k => num(Array.isArray(r) ? r[k] : 0))); }
    else { o.s = num(x.s); o.a = num(x.a); o.b = num(x.b); }
    return o;
  });
  out.notes = arr(d.notes).filter(withId).map(x => {
    const o = { id: String(x.id), t: str(x.t, 5000) };
    if (x.p != null) { o.p = num(x.p); o.x = num(x.x); o.y = num(x.y); } else { o.s = num(x.s); o.o = num(x.o); }
    return o;
  });
  out.quotes = arr(d.quotes).filter(withId).map(x => ({ id: String(x.id), t: str(x.t, 4000), pos: pos(x.pos) }));
  if (d.ink && typeof d.ink === 'object') {
    for (const [k, v] of Object.entries(d.ink).slice(0, 5000)) {
      if (!/^[A-Za-z0-9:x_.-]{1,60}$/.test(k) || !Array.isArray(v)) continue;
      out.ink[k] = v.slice(0, 2000).filter(s => s && typeof s === 'object' && Array.isArray(s.p)).map(s => ({
        c: /^#[0-9a-fA-F]{3,8}$/.test(s.c) ? s.c : '#222222', w: clamp01(s.w),
        p: s.p.slice(0, 5000).filter(q => Array.isArray(q) && q.length >= 2).map(q => [num(q[0]), num(q[1])])
      }));
    }
  }
  return out;
}
const clamp01 = v => Math.min(1, Math.max(0, num(v)));

export function mergeMarks(m, c) {
  const merge = (a, b) => { const ids = new Set(a.map(x => x.id)); b.forEach(x => { if (!ids.has(x.id)) a.push(x); }); };
  merge(m.hl, c.hl); merge(m.notes, c.notes); merge(m.quotes, c.quotes);
  c.bm.forEach(p => { if (!m.bm.some(q => JSON.stringify(q) === JSON.stringify(p))) m.bm.push(p); });
  Object.keys(c.ink).forEach(k => { if (!m.ink[k]) m.ink[k] = c.ink[k]; });
}

// ---- respaldo completo (biblioteca + marcas + ajustes; sin los archivos, que se reabren desde su origen) ----
export async function buildBackup(cfg) {
  const lib = await store.all('lib'), meta = await store.all('meta');
  return { app: 'lumilibro', kind: 'backup', v: 1, date: new Date().toISOString(), cfg, lib, meta };
}

export async function restoreBackup(file, cfg) {
  const d = JSON.parse(await file.text());
  if (d.app !== 'lumilibro' || d.kind !== 'backup' || !Array.isArray(d.lib) || !Array.isArray(d.meta)) throw new Error('Ese archivo no es un respaldo de Lumilibro.');
  let nl = 0, nm = 0;
  const have = new Set((await store.all('lib')).map(x => x.id));
  for (const l of d.lib.slice(0, 5000)) {
    if (!l || !ID.test(String(l.id || '')) || have.has(l.id)) continue;
    await store.put('lib', { id: l.id, name: str(l.name, 300) || 'Documento', type: ['pdf', 'docx', 'epub'].includes(l.type) ? l.type : 'pdf', size: num(l.size), opened: num(l.opened), pct: Math.min(100, Math.max(0, num(l.pct))) });
    nl++;
  }
  for (const m of d.meta.slice(0, 5000)) {
    if (!m || !ID.test(String(m.id || ''))) continue;
    const c = cleanMarks(m), cur = await store.get('meta', m.id);
    const base = cur || { id: m.id, pos: m.pos && typeof m.pos !== 'string' ? pos(m.pos) : null, profile: null, bm: [], hl: [], notes: [], quotes: [], ink: {} };
    mergeMarks(base, c); await store.put('meta', base); nm++;
  }
  return { nl, nm, cfg: d.cfg && typeof d.cfg === 'object' ? d.cfg : null };
}

export async function askPersist() {
  try {
    if (!navigator.storage || !navigator.storage.persist) return null;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch (e) { return null; }
}
