import * as store from './store.js';
import { openDoc, textNodes, offsetOf } from './docs.js';
import * as bk from './backup.js';
import * as lock from './lock.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const el = (t, c) => { const e = document.createElement(t); if (c) e.className = c; return e; };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 10);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
let toastT;
const toast = (m, ms = 2800) => { const o = $('#toast'); o.textContent = m; o.style.display = 'block'; clearTimeout(toastT); toastT = setTimeout(() => o.style.display = 'none', ms); };
const busy = v => $('#busyMsg').classList.toggle('show', v);

// ---------- perfiles y ajustes ----------
const PROF = {
  Día: { p: '#fffdf6', i: '#222', bri: 100, warm: 0, con: 100 },
  Cálido: { p: '#fbf3e0', i: '#3a2e1c', bri: 94, warm: 40, con: 100 },
  Sepia: { p: '#f1e4c8', i: '#4a3720', bri: 92, warm: 50, con: 95 },
  Noche: { p: '#1d2230', i: '#e3dccb', bri: 80, warm: 40, con: 95 }
};
let CFG = { prof: 'Día', auto: '21:00', def: {}, fs: 16, breakMin: 20, breakOn: false, since: 0, lastBackup: 0, bkSnooze: 0 };
try { Object.assign(CFG, JSON.parse(localStorage.getItem('lumilibro:cfg') || '{}')); } catch (e) {}
const saveCfg = () => { try { localStorage.setItem('lumilibro:cfg', JSON.stringify(CFG)); } catch (e) {} };

const S = { doc: null, id: null, meta: null, name: '', cur: 0, two: innerWidth > 760, prof: 'Día', bri: 100, warm: 0, con: 100, fs: CFG.fs,
  tool: null, busy: false, find: '', tab: 'indice', fw: 0, fh: 0, pad: 0, iw: 0, ih: 0, pageCount: 0, manual: false, bmPages: new Set(), rt: 0 };
const UNDO = [];
const pushUndo = f => { UNDO.push(f); if (UNDO.length > 60) UNDO.shift(); };

function applyLook(p) {
  S.prof = PROF[p.prof] ? p.prof : 'Día';
  const b = PROF[S.prof];
  S.bri = p.bri ?? b.bri; S.warm = p.warm ?? b.warm; S.con = p.con ?? b.con; S.fs = p.fs ?? CFG.fs;
}
function sync() {
  const r = document.documentElement.style, w = S.warm / 100;
  $('#light').style.background = `rgb(255,${255 - w * 38 | 0},${255 - w * 95 | 0})`;
  $('#dim').style.opacity = (100 - S.bri) / 100 * .6;
  $('#spread').style.filter = `drop-shadow(0 8px 24px rgba(0,0,0,.45)) contrast(${S.con}%)`;
  r.setProperty('--paper', PROF[S.prof].p); r.setProperty('--ink', PROF[S.prof].i); r.setProperty('--fs', S.fs + 'px');
  $('#spread').classList.toggle('night', S.prof === 'Noche');
  $('#rBri').value = S.bri; $('#rWarm').value = S.warm; $('#rCon').value = S.con; $('#rFs').value = S.fs; if (typeof adjShow === 'function') adjShow();
  $$('#profiles button').forEach(b => b.classList.toggle('on', b.textContent === S.prof));
}
function autoCheck() {
  if (!CFG.auto || S.manual || S.prof !== 'Día') return;
  const n = new Date(), m = n.getHours() * 60 + n.getMinutes(), [h, mi] = CFG.auto.split(':').map(Number);
  if (m >= h * 60 + mi || m < 6 * 60) { applyLook({ prof: 'Cálido', fs: S.fs }); sync(); }
}
setInterval(autoCheck, 60000);

// ---------- abrir archivos ----------
const EXT = { pdf: 'pdf', docx: 'docx', epub: 'epub' };
async function sha1(buf) {
  try { const h = await crypto.subtle.digest('SHA-1', buf); return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join(''); }
  catch (e) { return 'n' + buf.byteLength; }
}
async function openFile(file) {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (ext === 'doc') { toast('Los .doc antiguos no se pueden leer. Guárdalo como .docx o PDF desde Word.', 5500); return; }
  if (!EXT[ext]) { toast('Formato no compatible. Usa PDF, Word (.docx) o EPUB.', 4500); return; }
  busy(true);
  try { const buf = await file.arrayBuffer(); await load(await sha1(buf), EXT[ext], buf, file.name, file.size, true); }
  catch (e) { toast('No se pudo abrir: ' + e.message, 6000); }
  finally { busy(false); }
}
async function openFromLib(id) {
  busy(true);
  try {
    const [f, l] = await Promise.all([store.get('files', id), store.get('lib', id)]);
    if (!f || !l) throw new Error('El archivo ya no está guardado. Ábrelo de nuevo.');
    await load(id, l.type, await f.blob.arrayBuffer(), l.name, l.size, false);
  } catch (e) { toast('No se pudo abrir: ' + e.message, 6000); }
  finally { busy(false); }
}
async function load(id, type, buf, name, size, persist) {
  stopRead(); closeNote(); flushMeta();
  const doc = await openDoc(type, buf, name);
  if (persist) { bk.askPersist().then(v => { S.persisted = v; }); try { await store.put('files', { id, blob: new Blob([buf]) }); } catch (e) { toast('No pude guardar una copia en este equipo; se abre igual.'); } }
  let meta = null; try { meta = await store.get('meta', id); } catch (e) {}
  meta = Object.assign({ id, pos: null, profile: null, bm: [], hl: [], notes: [], quotes: [], ink: {} }, meta || {});
  S.doc = doc; S.id = id; S.meta = meta; S.name = name; S.find = ''; UNDO.length = 0;
  if (doc.kind === 'reflow') doc.ann = s => ({ hl: S.meta.hl.filter(h => h.s === s), notes: S.meta.notes.filter(n => n.s === s) });
  try { await store.put('lib', { id, name, type, size, opened: Date.now(), pct: 0 }); } catch (e) {}
  applyLook(meta.profile || CFG.def[type] || CFG.def._ || { prof: CFG.prof });
  S.manual = !!(meta.profile || CFG.def[type] || CFG.def._); autoCheck(); sync();
  $('#docname').textContent = name; $('#home').classList.remove('show');
  $('#rFs').disabled = doc.kind === 'fixed';
  await relayout(meta.pos);
  if (innerWidth <= 760) $('#drawer').classList.remove('show');
}

// ---------- diseño de página ----------
const aspect = () => S.doc && S.doc.kind === 'fixed' ? S.doc.aspect * (S.two ? 2 : 1) : (S.two ? 1.45 : .72);
function geometry() {
  const sp = $('#spread'); sp.style.setProperty('--ar', aspect());
  S.fw = Math.floor(S.two ? sp.clientWidth / 2 : sp.clientWidth); S.fh = Math.floor(sp.clientHeight);
}
async function relayout(pos) {
  if (!S.doc) { showHome(); return; }
  geometry(); const d = S.doc;
  if (d.kind === 'reflow') {
    S.pad = Math.round(Math.max(14, S.fw * .075)); const padB = Math.round(S.pad * 1.5);
    S.iw = Math.max(80, S.fw - 2 * S.pad); S.ih = Math.max(80, S.fh - S.pad - padB);
    d.layout(S.iw, S.ih); S.pageCount = d.total; S.cur = pos != null ? d.posToPage(pos) : 0;
  } else { S.pageCount = d.pageCount; S.cur = typeof pos === 'number' ? pos : 0; }
  S.cur = clamp(S.cur, 0, S.pageCount - 1); bmPages(); await render();
}
const pageOfPos = pos => S.doc.kind === 'fixed' ? pos : S.doc.posToPage(pos);
const posOfPage = p => S.doc.kind === 'fixed' ? p : S.doc.pageToPos(p);
function bmPages() { S.bmPages = new Set(S.meta ? S.meta.bm.map(pageOfPos) : []); }

// ---------- páginas ----------
function mkFace(i, cls, text = true) {
  const d = el('div', 'page ' + cls); d.dataset.i = i;
  if (i < 0 || i >= S.pageCount) { d._ready = Promise.resolve(); return d; }
  if (S.tool === 'pen') d.classList.add('pen');
  if (S.doc.kind === 'fixed') d._ready = fillPdf(d, i, text); else { fillReflow(d, i); d._ready = Promise.resolve(); }
  addOverlays(d, i);
  if (S.bmPages.has(i)) d.append(el('div', 'ribbon'));
  const n = el('div', 'num'); n.textContent = i + 1; d.append(n);
  return d;
}
async function fillPdf(d, i, text) {
  const b = await S.doc.bitmap(i, S.fw, S.fh);
  const wrap = el('div', 'pdfwrap');
  wrap.style.cssText = `width:${b.w}px;height:${b.h}px;left:${Math.round((S.fw - b.w) / 2)}px;top:${Math.round((S.fh - b.h) / 2)}px`;
  const cv = document.createElement('canvas'); cv.width = b.c.width; cv.height = b.c.height; cv.getContext('2d').drawImage(b.c, 0, 0);
  wrap.append(cv);
  const hl = el('div', 'hlayer'); wrap.append(hl); drawHl(hl, i);
  d.prepend(wrap);
  if (text) { const tl = el('div', 'textLayer'); wrap.append(tl); await S.doc.textLayer(i, tl, b.scale); }
}
function drawHl(layer, i) {
  layer.innerHTML = '';
  for (const h of S.meta.hl) if (h.p === i) for (const r of h.r) {
    const e = el('div'); e.style.cssText = `left:${r[0] * 100}%;top:${r[1] * 100}%;width:${r[2] * 100}%;height:${r[3] * 100}%`; layer.append(e);
  }
}
function fillReflow(d, i) {
  const { s, k } = S.doc.where(i);
  const vp = el('div', 'vp'); vp.style.cssText = `left:${S.pad}px;top:${S.pad}px;width:${S.iw}px;height:${S.ih}px;--ih:${S.ih}px`;
  const rf = S.doc.section(s).cloneNode(true);
  rf.style.cssText = `width:${S.iw}px;height:${S.ih}px;column-width:${S.iw}px;column-gap:0;column-fill:auto;transform:translateX(${-k * S.iw}px)`;
  vp.append(rf); d.prepend(vp);
}
async function render() {
  const sp = $('#spread');
  if (!S.doc) { sp.innerHTML = ''; showHome(); return; }
  const rt = ++S.rt;
  if (S.two) S.cur -= S.cur % 2;
  sp.innerHTML = '';
  const faces = S.two ? [mkFace(S.cur, 'left'), mkFace(S.cur + 1, 'right')] : [mkFace(S.cur, 'solo')];
  sp.append(...faces); ui();
  await Promise.all(faces.map(f => f._ready));
  if (rt !== S.rt) return;
  applyFind(); saveProgress(); prefetch();
}
function prefetch() {
  if (S.doc.kind !== 'fixed') return;
  const st = S.two ? 2 : 1;
  [S.cur + st, S.cur + st + (S.two ? 1 : 0), S.cur - st].forEach(p => { if (p >= 0 && p < S.pageCount) S.doc.bitmap(p, S.fw, S.fh).catch(() => {}); });
}
function ui() {
  $('#pg').textContent = S.pageCount ? (S.two ? `${S.cur + 1}-${Math.min(S.cur + 2, S.pageCount)}` : S.cur + 1) + '/' + S.pageCount : '–';
  $('#seek').max = Math.max(1, S.pageCount); $('#seek').value = S.cur + 1;
  $('#bMode').innerHTML = S.two ? '<span>▯▯</span>2 págs' : '<span>▯</span>1 pág';
  $('#bBm').classList.toggle('on', S.bmPages.has(S.cur) || (S.two && S.bmPages.has(S.cur + 1)));
  [['hi', 'Hi'], ['note', 'Note'], ['pen', 'Pen']].forEach(([t, b]) => $('#b' + b).classList.toggle('on', S.tool === t));
  $('#bPanel').classList.toggle('on', $('#panel').classList.contains('show'));
  $('#bRead').classList.toggle('on', $('#readbar').classList.contains('show'));
  $('#bFocus').classList.toggle('on', $('#focus').classList.contains('show'));
  $('#bBreak').classList.toggle('on', CFG.breakOn);
  $('#bMenu').classList.toggle('on', $('#drawer').classList.contains('show'));
  if ($('#drawer').classList.contains('show') && S.tab !== 'buscar') drawer();
}
let mt;
function saveMetaSoon() { clearTimeout(mt); mt = setTimeout(flushMeta, 700); }
async function flushMeta() {
  clearTimeout(mt); if (!S.id || !S.meta) return;
  try {
    await store.put('meta', S.meta);
    const l = await store.get('lib', S.id);
    if (l) { l.pct = S.pageCount ? Math.round((S.cur + 1) / S.pageCount * 100) : 0; l.opened = Date.now(); await store.put('lib', l); }
  } catch (e) {}
}
function saveProgress() { try { S.meta.pos = posOfPage(S.cur); } catch (e) {} saveMetaSoon(); }
addEventListener('visibilitychange', () => { if (document.hidden) flushMeta(); });

// ---------- giro de página ----------
async function startFlip(dir) {
  const sp = $('#spread'), st = S.two ? 2 : 1, nxt = S.cur + dir * st;
  if (nxt < 0 || nxt >= S.pageCount) return null;
  const W = sp.clientWidth, fw = S.two ? W / 2 : W;
  let fi, bi, under;
  if (dir > 0) { fi = S.two ? S.cur + 1 : S.cur; bi = S.two ? S.cur + 2 : -1; under = S.two ? S.cur + 3 : S.cur + 1; }
  else { fi = S.cur; bi = S.two ? S.cur - 1 : -1; under = S.two ? S.cur - 2 : S.cur - 1; }
  const side = S.two ? (dir > 0 ? 'right' : 'left') : 'solo';
  const underEl = mkFace(under, side, false), frontEl = mkFace(fi, side, false);
  const backEl = bi >= 0 ? mkFace(bi, dir > 0 ? 'left' : 'right', false) : Object.assign(el('div', 'page solo'), { _ready: Promise.resolve() });
  await Promise.all([underEl._ready, frontEl._ready, backEl._ready]);
  S.rt++;
  const pg = sp.querySelectorAll(':scope > .page');
  if (S.two) (dir > 0 ? pg[1] : pg[0]).replaceWith(underEl); else pg[0].replaceWith(underEl);
  const f = el('div', 'flip'); f.style.width = fw + 'px'; f.style.transformOrigin = dir > 0 ? 'left center' : 'right center';
  f.style.left = (dir > 0 && S.two ? W / 2 : 0) + 'px';
  const fr = el('div', 'face front'); fr.append(frontEl);
  const bk = el('div', 'face back'); bk.append(backEl);
  const sh = el('div', 'shade'); fr.append(sh); f.append(fr, bk); sp.append(f);
  return { f, dir, nxt, sh, fw };
}
function setProg(o, p) { o.f.style.transform = `rotateY(${(o.dir > 0 ? -180 : 180) * p}deg)`; o.sh.style.opacity = 1 - Math.abs(p - .5) * 1.6; }
function endFlip(o, go, cb) {
  o.f.style.transition = 'transform .45s ease-in-out';
  requestAnimationFrame(() => setProg(o, go ? 1 : 0));
  setTimeout(() => { if (go) S.cur = o.nxt; S.busy = false; render(); cb && cb(); }, 470);
}
async function flip(dir, cb) {
  if (S.busy || !S.doc) return false;
  S.busy = true; const o = await startFlip(dir);
  if (!o) { S.busy = false; return false; }
  setProg(o, 0); o.f.getBoundingClientRect(); endFlip(o, true, cb); return true;
}
let drag = null;
const prog = d => clamp(Math.abs(d.dx || 0) / (d.o.fw * .9), 0, 1);
$('#stage').addEventListener('pointerdown', e => {
  if (!S.doc || S.busy || S.tool || e.target.closest('.pin,.pinabs,#home,#ned') || !e.target.closest('.page')) return;
  const r = $('#spread').getBoundingClientRect();
  drag = { x0: e.clientX, dir: (e.clientX - r.left) / r.width > .5 ? 1 : -1, o: null, dx: 0 };
});
addEventListener('pointermove', e => {
  const d = drag; if (!d) return; d.dx = e.clientX - d.x0;
  if (!d.o) {
    if (!d.starting && Math.abs(d.dx) >= 12 && Math.sign(-d.dx) === d.dir) {
      getSelection().removeAllRanges(); d.starting = true; S.busy = true;
      startFlip(d.dir).then(o => {
        if (!o) { S.busy = false; if (drag === d) drag = null; return; }
        d.o = o; d.p = prog(d); setProg(o, d.p); if (d.up) endFlip(o, d.p > .3);
      });
    }
    return;
  }
  d.p = prog(d); setProg(d.o, d.p);
});
addEventListener('pointerup', () => {
  const d = drag; if (!d) return; drag = null;
  if (d.o) endFlip(d.o, d.p > .3); else if (d.starting) d.up = true;
});

// ---------- selección: subrayar, copiar, cita ----------
const pageOf = n => { const e = n.nodeType === 3 ? n.parentElement : n; return e && e.closest ? e.closest('#spread .page') : null; };
let selTxt = '', selRange = null, selPgEl = null, selT;
function dedupe(rects) {
  const rs = rects.filter(r => r.width > 1 && r.height > 1).sort((a, b) => b.width * b.height - a.width * a.height), out = [];
  for (const r of rs) if (!out.some(o => r.left >= o.left - 1 && r.right <= o.right + 1 && r.top >= o.top - 1 && r.bottom <= o.bottom + 1)) out.push(r);
  return out;
}
function applyHL(pg, range) {
  const i = +pg.dataset.i, id = uid(); let h;
  if (S.doc.kind === 'fixed') {
    const w = pg.querySelector('.pdfwrap'); if (!w) return; const wr = w.getBoundingClientRect();
    const rects = dedupe([...range.getClientRects()]).map(r => [(r.left - wr.left) / wr.width, (r.top - wr.top) / wr.height, r.width / wr.width, r.height / wr.height]);
    if (!rects.length) return;
    h = { id, p: i, r: rects, t: range.toString().trim() }; S.meta.hl.push(h); drawHl(w.querySelector('.hlayer'), i);
  } else {
    const rf = pg.querySelector('.rf'); if (!rf) return;
    let a = offsetOf(rf, range.startContainer, range.startOffset), b = offsetOf(rf, range.endContainer, range.endOffset);
    if (a > b) [a, b] = [b, a]; if (b - a < 1) return;
    const { s } = S.doc.where(i); h = { id, s, a, b, t: range.toString().trim() }; S.meta.hl.push(h); S.doc.invalidate(s);
  }
  pushUndo(() => removeHl(h.id)); saveMetaSoon(); getSelection().removeAllRanges(); hideSel();
  if (S.doc.kind === 'reflow') render();
}
function removeHl(id) {
  const h = S.meta.hl.find(x => x.id === id); if (!h) return;
  S.meta.hl = S.meta.hl.filter(x => x.id !== id); if (S.doc.kind === 'reflow') S.doc.invalidate(h.s);
  saveMetaSoon(); render();
}
function posOfRange(pg, range) {
  const i = +pg.dataset.i; if (S.doc.kind === 'fixed') return i;
  const rf = pg.querySelector('.rf'); return { s: S.doc.where(i).s, o: offsetOf(rf, range.startContainer, range.startOffset) };
}
function showSel(rc) {
  const b = $('#sel'); b.style.display = 'flex';
  $('#defl').href = 'https://es.wiktionary.org/wiki/' + encodeURIComponent(selTxt.split(/\s+/)[0].toLowerCase().replace(/[^\p{L}]/gu, ''));
  b.style.left = clamp(rc.left + rc.width / 2 - 100, 6, innerWidth - 230) + 'px'; b.style.top = Math.max(6, rc.top - 46) + 'px';
}
function hideSel() { $('#sel').style.display = 'none'; }
document.addEventListener('selectionchange', () => {
  clearTimeout(selT);
  selT = setTimeout(() => {
    const s = getSelection(); if (!S.doc || !s.rangeCount || s.isCollapsed) return;
    const r = s.getRangeAt(0), pg = pageOf(r.startContainer);
    if (!pg || pg !== pageOf(r.endContainer)) return;
    selRange = r.cloneRange(); selPgEl = pg; selTxt = s.toString().trim(); if (!selTxt) return;
    if (S.tool === 'hi') applyHL(pg, selRange); else showSel(r.getBoundingClientRect());
  }, 450);
});
$('#sel').addEventListener('mousedown', e => e.preventDefault());
$('#sel').addEventListener('click', e => {
  const a = e.target.dataset.a; if (!a) return;
  if (a === 'hl' && selRange && selPgEl) applyHL(selPgEl, selRange);
  if (a === 'copy') { try { navigator.clipboard.writeText(selTxt); toast('Copiado'); } catch (_) {} }
  if (a === 'quote' && selRange && selPgEl) {
    const q = { id: uid(), t: selTxt, pos: posOfRange(selPgEl, selRange) }; S.meta.quotes.push(q); saveMetaSoon(); toast('Cita guardada en Marcas');
    pushUndo(() => { S.meta.quotes = S.meta.quotes.filter(x => x !== q); });
  }
  hideSel(); getSelection().removeAllRanges();
});
addEventListener('pointerdown', e => { if (!e.target.closest('#sel')) hideSel(); if (!e.target.closest('#ned,.pin,.pinabs')) closeNote(); });

// ---------- notas ----------
function caretAt(x, y) {
  if (document.caretPositionFromPoint) { const p = document.caretPositionFromPoint(x, y); return p && { node: p.offsetNode, off: p.offset }; }
  if (document.caretRangeFromPoint) { const r = document.caretRangeFromPoint(x, y); return r && { node: r.startContainer, off: r.startOffset }; }
  return null;
}
function mkPin(n) {
  const p = el('div', 'pinabs'); p.textContent = '📝'; p.style.left = n.x * 100 + '%'; p.style.top = n.y * 100 + '%'; p.dataset.id = n.id;
  let st = null, moved = false;
  p.addEventListener('pointerdown', e => { st = { x: e.clientX, y: e.clientY }; moved = false; p.setPointerCapture(e.pointerId); e.stopPropagation(); });
  p.addEventListener('pointermove', e => {
    if (!st) return; if (Math.abs(e.clientX - st.x) + Math.abs(e.clientY - st.y) > 6) moved = true;
    if (moved) { const r = p.parentElement.getBoundingClientRect(); n.x = clamp((e.clientX - r.left) / r.width, .02, .98); n.y = clamp((e.clientY - r.top) / r.height, .02, .98); p.style.left = n.x * 100 + '%'; p.style.top = n.y * 100 + '%'; }
  });
  p.addEventListener('pointerup', () => { if (!st) return; st = null; if (moved) saveMetaSoon(); else openNote(n, p); });
  return p;
}
function addOverlays(d, i) {
  const ink = el('canvas', 'ink'), dpr = Math.min(2, devicePixelRatio || 1);
  ink.width = Math.round(S.fw * dpr); ink.height = Math.round(S.fh * dpr); d.append(ink); drawInk(ink, i); wireInk(ink, i);
  if (S.doc.kind === 'fixed') S.meta.notes.filter(n => n.p === i).forEach(n => d.append(mkPin(n)));
}
const inkKey = i => S.doc.kind === 'fixed' ? 'p' + i : `r${S.fw}x${S.fh}f${S.fs}:${i}`;
function drawInk(c, i) {
  const x = c.getContext('2d'); x.clearRect(0, 0, c.width, c.height); x.lineCap = 'round'; x.lineJoin = 'round';
  for (const s of S.meta.ink[inkKey(i)] || []) {
    x.strokeStyle = s.c; x.lineWidth = s.w * c.width; x.beginPath();
    s.p.forEach((q, k) => k ? x.lineTo(q[0] * c.width, q[1] * c.height) : x.moveTo(q[0] * c.width, q[1] * c.height)); x.stroke();
  }
}
function wireInk(c, i) {
  let cur = null;
  const add = e => { const r = c.getBoundingClientRect(); cur.p.push([(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]); drawInk(c, i); };
  c.addEventListener('pointerdown', e => {
    if (S.tool !== 'pen') return; c.setPointerCapture(e.pointerId);
    cur = { c: S.prof === 'Noche' ? '#ffd36b' : '#1f4fa8', w: .004, p: [] };
    const k = inkKey(i); (S.meta.ink[k] = S.meta.ink[k] || []).push(cur); add(e);
  });
  c.addEventListener('pointermove', e => { if (cur) add(e); });
  c.addEventListener('pointerup', () => {
    if (!cur) return; const s = cur, k = inkKey(i); cur = null;
    pushUndo(() => { const a = S.meta.ink[k]; const ix = a ? a.indexOf(s) : -1; if (ix >= 0) a.splice(ix, 1); render(); }); saveMetaSoon();
  });
}
let curNote = null;
function openNote(n, anchor) {
  curNote = n; const ned = $('#ned'), ta = $('#nta'); ta.value = n.t || ''; ned.style.display = 'block';
  const r = anchor ? anchor.getBoundingClientRect() : { left: 100, bottom: 100 };
  ned.style.left = clamp(r.left, 8, innerWidth - ned.offsetWidth - 8) + 'px'; ned.style.top = clamp(r.bottom + 6, 8, innerHeight - ned.offsetHeight - 8) + 'px'; ta.focus();
}
function closeNote() { $('#ned').style.display = 'none'; curNote = null; }
$('#nta').addEventListener('input', () => { if (curNote) { curNote.t = $('#nta').value; saveMetaSoon(); } });
$('#nok').onclick = closeNote;
$('#ndel').onclick = () => { if (curNote) removeNote(curNote.id); };
function removeNote(id) {
  const n = S.meta.notes.find(x => x.id === id); if (!n) return;
  S.meta.notes = S.meta.notes.filter(x => x.id !== id); closeNote(); saveMetaSoon();
  if (S.doc.kind === 'reflow') S.doc.invalidate(n.s); render();
}
async function addNoteAt(e, pg) {
  const i = +pg.dataset.i;
  if (S.doc.kind === 'fixed') {
    const r = pg.getBoundingClientRect();
    const n = { id: uid(), p: i, x: clamp((e.clientX - r.left) / r.width, .03, .97), y: clamp((e.clientY - r.top) / r.height, .03, .97), t: '' };
    S.meta.notes.push(n); const pin = mkPin(n); pg.append(pin); openNote(n, pin); pushUndo(() => removeNote(n.id));
  } else {
    const rf = pg.querySelector('.rf'), cp = caretAt(e.clientX, e.clientY);
    if (!cp || !rf.contains(cp.node)) { toast('Toca sobre el texto para poner la nota.'); return; }
    const n = { id: uid(), s: S.doc.where(i).s, o: offsetOf(rf, cp.node, cp.off), t: '' };
    S.meta.notes.push(n); S.doc.invalidate(n.s); pushUndo(() => removeNote(n.id));
    await render(); openNote(n, $(`.pin[data-id="${n.id}"]`));
  }
  saveMetaSoon();
}
$('#stage').addEventListener('click', e => {
  if (!S.doc) return;
  const pin = e.target.closest('.pin');
  if (pin) { const n = S.meta.notes.find(x => x.id === pin.dataset.id); if (n) openNote(n, pin); return; }
  const pg = e.target.closest('.page');
  if (S.tool === 'note' && pg && !e.target.closest('.pinabs')) addNoteAt(e, pg);
});

// ---------- búsqueda en la página ----------
function wrapText(root, re, cls) {
  for (const n of textNodes(root)) {
    if (!re.test(n.nodeValue)) { re.lastIndex = 0; continue; } re.lastIndex = 0;
    const f = document.createDocumentFragment(); let last = 0, m;
    while ((m = re.exec(n.nodeValue))) {
      f.append(n.nodeValue.slice(last, m.index)); const s = el('span', cls); s.textContent = m[0]; f.append(s); last = m.index + m[0].length;
      if (m[0].length === 0) re.lastIndex++;
    }
    f.append(n.nodeValue.slice(last)); n.replaceWith(f);
  }
}
function applyFind() {
  $$('#spread .hit').forEach(h => h.replaceWith(document.createTextNode(h.textContent)));
  if (S.find.length < 2) return;
  const re = new RegExp(S.find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
  $$('#spread .page').forEach(pg => { const root = pg.querySelector('.rf') || pg.querySelector('.textLayer'); if (root) wrapText(root, re, 'hit'); });
}

// ---------- panel lateral ----------
const TABS = [['indice', 'Índice'], ['buscar', 'Buscar'], ['marcas', 'Marcas'], ['biblioteca', 'Biblioteca']];
$('#tabs').innerHTML = TABS.map(([k, t]) => `<button data-k="${k}">${t}</button>`).join('');
$('#tabs').onclick = e => { if (e.target.dataset.k) { S.tab = e.target.dataset.k; drawer(); } };
function go(pos) {
  S.cur = clamp(pageOfPos(pos), 0, S.pageCount - 1); if (innerWidth <= 760) $('#drawer').classList.remove('show');
  render();
}
const pageLabel = pos => pageOfPos(pos) + 1;
const typeIcon = t => t === 'pdf' ? '📕' : t === 'docx' ? '📘' : '📗';
let drawTok = 0;
async function drawer() {
  $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.k === S.tab));
  const b = $('#dbody'), tok = ++drawTok; let h = '';
  if (S.tab === 'indice') {
    if (!S.doc) h = '<p>Abre un archivo para ver su índice.</p>';
    else {
      b.innerHTML = '<p>Cargando…</p>'; let o = [];
      try { o = await S.doc.outline(); } catch (e) {} if (tok !== drawTok) return;
      S.outline = o;
      h = o.length ? '<h4>Contenido del documento</h4>' + o.map((x, i) => `<div class="it" data-o="${i}" style="margin-left:${Math.min(x.l, 4) * 12}px"><div class="tx">${esc(x.t)}<small>pág. ${pageLabel(x.pos)}</small></div></div>`).join('')
        : '<p style="opacity:.7">Este archivo no trae títulos ni marcadores. Usa la pestaña Buscar.</p>';
    }
  }
  if (S.tab === 'buscar') { h = `<input type="search" id="q" placeholder="Buscar en el documento" value="${esc(S.find)}"><div id="res"></div>`; b.innerHTML = h; bindSearch(); return; }
  if (S.tab === 'marcas') {
    if (!S.doc) h = '<p>Abre un archivo para ver tus marcas.</p>';
    else {
      const m = S.meta, pl = p => pageLabel(p);
      h = '<h4>Marcadores</h4>' + (m.bm.map((p, i) => `<div class="it" data-bm="${i}"><div class="tx">🔖 Página ${pl(p)}</div><button class="x" data-xbm="${i}">✕</button></div>`).join('') || '<small>Sin marcadores</small>')
        + '<h4>Subrayados</h4>' + (m.hl.map(x => `<div class="it" data-hl="${esc(x.id)}"><div class="tx">${esc(x.t.slice(0, 160))}<small>pág. ${pl(x.p != null ? x.p : { s: x.s, o: x.a })}</small></div><button class="x" data-xhl="${esc(x.id)}">✕</button></div>`).join('') || '<small>Sin subrayados</small>')
        + '<h4>Notas</h4>' + (m.notes.map(x => `<div class="it" data-nt="${esc(x.id)}"><div class="tx">📝 ${esc(x.t || '(nota vacía)')}<small>pág. ${pl(x.p != null ? x.p : { s: x.s, o: x.o })}</small></div><button class="x" data-xnt="${esc(x.id)}">✕</button></div>`).join('') || '<small>Sin notas</small>')
        + '<h4>Citas</h4>' + (m.quotes.map(x => `<div class="it" data-q="${esc(x.id)}"><div class="tx">❝ ${esc(x.t.slice(0, 200))}<small>pág. ${pl(x.pos)}</small></div><button class="x" data-xq="${esc(x.id)}">✕</button></div>`).join('') || '<small>Selecciona texto y toca “❝ Cita”</small>')
        + '<h4>Compartir y respaldar</h4><div class="it" data-act="txt"><div class="tx">Exportar resumen (texto)<small>subrayados, notas y citas</small></div></div>'
        + '<div class="it" data-act="exp"><div class="tx">Exportar mis marcas (archivo)<small>para respaldar o pasar a otro equipo</small></div></div>'
        + '<div class="it" data-act="imp"><div class="tx">Importar marcas<small>de un archivo .lumilibro.json</small></div></div>';
    }
  }
  if (S.tab === 'biblioteca') {
    let lib = []; try { lib = (await store.all('lib')).sort((a, b) => b.opened - a.opened); } catch (e) {} if (tok !== drawTok) return;
    h = '<button id="bOpen" style="width:100%">+ Abrir archivo (PDF, Word, EPUB)</button><h4>Seguir leyendo</h4>'
      + (lib.map(x => `<div class="it" data-lib="${esc(x.id)}"><div class="tx">${typeIcon(x.type)} ${esc(x.name)}<small>${x.pct || 0}% leído${x.id === S.id ? ' · abierto ahora' : ''}</small></div><button class="x" data-xlib="${esc(x.id)}" title="Quitar de la biblioteca">✕</button></div>`).join('') || '<small>Aún no has abierto archivos.</small>')
      + '<p style="opacity:.6">Se guarda una copia del archivo y la página donde quedaste, solo en este equipo.</p>'
      + '<h4>Respaldar y restaurar</h4><div class="it" data-act="bkfull"><div class="tx">Respaldar todo (archivo)<small>biblioteca, marcas y ajustes de todos los documentos</small></div></div>'
      + '<div class="it" data-act="bkres"><div class="tx">Restaurar respaldo<small>suma lo del respaldo; no borra lo que ya tienes</small></div></div>';
  }
  if (tok === drawTok) b.innerHTML = h;
}
$('#dbody').addEventListener('click', async e => {
  const t = e.target, it = t.closest('.it'); if (t.id === 'bOpen') { $('#file').click(); return; }
  const g = k => t.dataset[k];
  if (g('xbm') != null) { S.meta.bm.splice(+g('xbm'), 1); bmPages(); saveMetaSoon(); render(); return; }
  if (g('xhl')) { removeHl(g('xhl')); return; }
  if (g('xnt')) { removeNote(g('xnt')); return; }
  if (g('xq')) { S.meta.quotes = S.meta.quotes.filter(x => x.id !== g('xq')); saveMetaSoon(); drawer(); return; }
  if (g('xlib')) {
    if (!confirm('¿Quitar este archivo de la biblioteca? También se borran sus marcas en este equipo.')) return;
    const id = g('xlib'); try { await store.del('lib', id); await store.del('files', id); await store.del('meta', id); } catch (_) {}
    if (id === S.id) { S.doc = null; S.id = null; S.meta = null; $('#docname').textContent = 'Lumilibro'; render(); } drawer(); return;
  }
  if (!it) return;
  if (it.dataset.o != null) go(S.outline[+it.dataset.o].pos);
  else if (it.dataset.bm != null) go(S.meta.bm[+it.dataset.bm]);
  else if (it.dataset.hl) { const x = S.meta.hl.find(y => y.id === it.dataset.hl); go(x.p != null ? x.p : { s: x.s, o: x.a }); }
  else if (it.dataset.nt) { const x = S.meta.notes.find(y => y.id === it.dataset.nt); go(x.p != null ? x.p : { s: x.s, o: x.o }); }
  else if (it.dataset.q) go(S.meta.quotes.find(y => y.id === it.dataset.q).pos);
  else if (it.dataset.lib) { if (it.dataset.lib !== S.id) openFromLib(it.dataset.lib); }
  else if (it.dataset.act === 'txt') exportText();
  else if (it.dataset.act === 'exp') exportMarks();
  else if (it.dataset.act === 'imp') $('#fileImp').click();
  else if (it.dataset.act === 'bkfull') fullBackup();
  else if (it.dataset.act === 'bkres') $('#fileBk').click();
  else if (it.dataset.res != null) go(S.results[+it.dataset.res].pos);
});
// búsqueda en el documento
let searchTok = 0;
const snip = (x, k, n) => (k > 25 ? '…' : '') + x.slice(Math.max(0, k - 25), k + n + 40).replace(/\s+/g, ' ') + '…';
function bindSearch() {
  const q = $('#q'); let t;
  q.oninput = () => { clearTimeout(t); t = setTimeout(() => runSearch(q.value.trim()), 250); };
  if (S.find) runSearch(S.find);
}
async function runSearch(term) {
  const tok = ++searchTok; S.find = term; applyFind(); const res = $('#res'); if (!res) return;
  if (!S.doc) { res.innerHTML = '<small>Abre un archivo primero.</small>'; return; }
  if (term.length < 2) { res.innerHTML = ''; return; }
  const t = term.toLowerCase(), out = [];
  const paint = fin => {
    if (tok !== searchTok) return; S.results = out;
    res.innerHTML = out.map((r, i) => `<div class="it" data-res="${i}"><div class="tx">${esc(r.sn)}<small>pág. ${r.label}</small></div></div>`).join('') + (fin ? (out.length ? '' : '<small>Sin resultados</small>') : '<small>Buscando…</small>');
  };
  if (S.doc.kind === 'fixed') {
    for (let p = 0; p < S.doc.pageCount && out.length < 80; p++) {
      if (tok !== searchTok) return;
      const x = await S.doc.pageText(p), k = x.toLowerCase().indexOf(t);
      if (k >= 0) out.push({ pos: p, label: p + 1, sn: snip(x, k, t.length) });
      if (p % 15 === 0) paint(false);
    }
  } else {
    for (let s = 0; s < S.doc.sections.length; s++) {
      const x = S.doc.text(s), xl = x.toLowerCase(); let k = -1, c = 0;
      while ((k = xl.indexOf(t, k + 1)) >= 0 && c++ < 40 && out.length < 80) out.push({ pos: { s, o: k }, sn: snip(x, k, t.length) });
    }
    const labs = S.doc.posToPages(out.map(r => r.pos)); out.forEach((r, i) => r.label = labs[i] + 1);
  }
  paint(true);
}
// exportar / importar
function download(blob, name) { const a = el('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }
function exportMarks() {
  const m = S.meta, data = { app: 'lumilibro', v: 1, docId: S.id, doc: S.name, bm: m.bm, hl: m.hl, notes: m.notes, quotes: m.quotes, ink: m.ink };
  download(new Blob([JSON.stringify(data)], { type: 'application/json' }), S.name.replace(/\.[^.]+$/, '') + '.lumilibro.json'); toast('Marcas exportadas');
}
async function importMarks(file) {
  try {
    const d = JSON.parse(await file.text());
    if (d.app !== 'lumilibro' || d.docId !== S.id) { toast('Ese archivo de marcas es de otro documento.', 5000); return; }
    bk.mergeMarks(S.meta, bk.cleanMarks(d));
    if (S.doc.kind === 'reflow') S.doc.cache = []; bmPages(); saveMetaSoon(); await render(); toast('Marcas importadas');
  } catch (e) { toast('No pude leer ese archivo de marcas.'); }
}
function exportText() {
  const m = S.meta, L = [`Resumen de “${S.name}”`, ''];
  const sec = (t, a) => { if (a.length) { L.push(t, ...a, ''); } };
  sec('SUBRAYADOS', m.hl.map(x => `• (pág. ${pageLabel(x.p != null ? x.p : { s: x.s, o: x.a })}) ${x.t}`));
  sec('NOTAS', m.notes.map(x => `• (pág. ${pageLabel(x.p != null ? x.p : { s: x.s, o: x.o })}) ${x.t || '(vacía)'}`));
  sec('CITAS', m.quotes.map(x => `• (pág. ${pageLabel(x.pos)}) ${x.t}`));
  sec('MARCADORES', m.bm.map(p => `• Página ${pageLabel(p)}`));
  download(new Blob([L.join('\n')], { type: 'text/plain;charset=utf-8' }), S.name.replace(/\.[^.]+$/, '') + ' - resumen.txt');
}

// ---------- leer en voz alta ----------
let reading = false, words = [], wIdx = -1, fbTimer = null;
const SS = window.speechSynthesis;
function loadVoices() {
  const v = (SS && SS.getVoices() || []).filter(x => /^es/i.test(x.lang));
  $('#rVoice').innerHTML = (v.length ? v : [{ name: 'Voz predeterminada' }]).map((x, i) => `<option value="${i}">${esc(x.name)}</option>`).join(''); $('#rVoice')._v = v;
}
if (SS) { loadVoices(); SS.onvoiceschanged = loadVoices; } else $('#rVoice').innerHTML = '<option>Sin voces en este navegador</option>';
$('#rRate').oninput = e => { $('#rRateV').textContent = (+e.target.value).toFixed(1) + '×'; };
function prepWords(pg) {
  words = []; let text = '';
  const root = pg.querySelector('.rf') || pg.querySelector('.textLayer'); if (!root) return '';
  const area = (pg.querySelector('.vp') || pg.querySelector('.pdfwrap') || pg).getBoundingClientRect();
  for (const n of textNodes(root)) {
    if (!n.nodeValue.trim()) continue;
    const r = document.createRange(); r.selectNodeContents(n); const b = r.getBoundingClientRect();
    if (b.right < area.left || b.left > area.right || b.bottom < area.top || b.top > area.bottom) continue;
    const f = document.createDocumentFragment(), sp = [];
    n.nodeValue.split(/(\s+)/).forEach(t => { if (!t) return; if (/^\s+$/.test(t)) { f.append(t); return; } const s = document.createElement('span'); s.textContent = t; f.append(s); sp.push(s); });
    n.replaceWith(f);
    for (const s of sp) {
      const rb = s.getBoundingClientRect(), cx = (rb.left + rb.right) / 2, cy = (rb.top + rb.bottom) / 2;
      if (cx >= area.left && cx <= area.right && cy >= area.top && cy <= area.bottom) { words.push({ el: s, a: text.length, b: text.length + s.textContent.length }); text += s.textContent + ' '; }
    }
  }
  return text;
}
function mark(k) {
  if (k === wIdx || k < 0 || !words[k]) return;
  if (words[wIdx]) words[wIdx].el.classList.remove('rw'); wIdx = k; const e = words[k].el; e.classList.add('rw');
  if ($('#focus').classList.contains('show')) setFocusY(e.getBoundingClientRect().top + e.offsetHeight / 2);
}
function pagesToRead() { return $$('#spread .page').filter(p => p.querySelector('.rf,.textLayer')); }
function speakPages(list, idx) {
  if (!reading) return;
  if (idx >= list.length) {
    flip(1, () => { if (reading) setTimeout(() => speakPages(pagesToRead(), 0), 300); }).then(ok => { if (!ok) stopRead(); });
    return;
  }
  const text = prepWords(list[idx]); wIdx = -1; let got = false; clearInterval(fbTimer);
  const finish = () => { clearInterval(fbTimer); if (reading) speakPages(list, idx + 1); };
  if (!text.trim()) { finish(); return; }
  const fallback = () => {
    let k = 0; const ms = 60000 / (170 * (+$('#rRate').value)); clearInterval(fbTimer);
    fbTimer = setInterval(() => { if (!reading) return clearInterval(fbTimer); mark(k++); if (k >= words.length) { clearInterval(fbTimer); setTimeout(finish, 300); } }, ms);
  };
  if (!SS) { fallback(); return; }
  const u = new SpeechSynthesisUtterance(text); u.lang = 'es-CL';
  const v = $('#rVoice')._v; if (v && v[+$('#rVoice').value]) { u.voice = v[+$('#rVoice').value]; u.lang = u.voice.lang; }
  u.rate = +$('#rRate').value;
  u.onboundary = e => { got = true; let k = words.findIndex(w => w.a > e.charIndex) - 1; if (k < -1) k = words.length - 1; mark(Math.max(0, k)); };
  u.onend = finish; u.onerror = () => {};
  SS.cancel(); SS.speak(u);
  setTimeout(() => { if (reading && !got && words.length) { SS.cancel(); fallback(); } }, 1800);
}
function startRead() { if (reading || !S.doc) return; reading = true; $('#rPlay').textContent = '⏸ Pausar'; speakPages(pagesToRead(), 0); }
function stopRead() { if (!reading) return; reading = false; clearInterval(fbTimer); SS && SS.cancel(); $('#rPlay').textContent = '▶ Leer'; if (S.doc) render(); }
$('#rPlay').onclick = () => reading ? stopRead() : startRead(); $('#rStop').onclick = stopRead;
$('#bRead').onclick = () => { $('#readbar').classList.toggle('show'); ui(); };

// ---------- modo enfoque ----------
function setFocusY(y) { const r = $('#stage').getBoundingClientRect(); $('#focus').style.setProperty('--fy', (y - r.top) + 'px'); }
$('#stage').addEventListener('pointermove', e => { if ($('#focus').classList.contains('show') && !reading) setFocusY(e.clientY); });
$('#stage').addEventListener('pointerdown', e => { if ($('#focus').classList.contains('show')) setFocusY(e.clientY); });
$('#bFocus').onclick = () => { $('#focus').classList.toggle('show'); if ($('#focus').classList.contains('show')) setFocusY($('#stage').getBoundingClientRect().top + $('#stage').clientHeight / 2); ui(); };

// ---------- pausas 20-20-20 ----------
let lastBreak = Date.now(), pTimer = null, cd = 0;
function showPause() { $('#pause').classList.add('show'); cd = 20; $('#pcount').textContent = cd; clearInterval(pTimer); pTimer = setInterval(() => { $('#pcount').textContent = --cd; if (cd <= 0) hidePause(); }, 1000); }
function hidePause() { clearInterval(pTimer); $('#pause').classList.remove('show'); lastBreak = Date.now(); }
setInterval(() => { if (CFG.breakOn && !reading && S.doc && Date.now() - lastBreak >= CFG.breakMin * 60000) showPause(); }, 5000);
$('#bBreak').onclick = () => { CFG.breakOn = !CFG.breakOn; saveCfg(); lastBreak = Date.now(); if (CFG.breakOn) $('#panel').classList.add('show'); ui(); };
$('#sBreak').onchange = e => { CFG.breakMin = +e.target.value; saveCfg(); lastBreak = Date.now(); };
$('#bBreakInfo').onclick = () => { showPause(); $('#pinfo').style.display = 'block'; };
$('#pInfo').onclick = () => { const i = $('#pinfo'); i.style.display = i.style.display === 'block' ? 'none' : 'block'; };
$('#pSkip').onclick = hidePause; $('#pLater').onclick = () => { hidePause(); lastBreak = Date.now() - (CFG.breakMin - 5) * 60000; };

// ---------- controles ----------
Object.keys(PROF).forEach(n => { const b = el('button'); b.textContent = n; b.onclick = () => { S.manual = true; applyLook({ prof: n, fs: S.fs }); sync(); }; $('#profiles').append(b); });
$('#prev').onclick = () => flip(-1); $('#next').onclick = () => flip(1);
addEventListener('keydown', e => {
  if (e.target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
  if (e.key === 'ArrowRight') flip(1); if (e.key === 'ArrowLeft') flip(-1);
});
$('#seek').oninput = e => { if (!S.doc) return; S.cur = +e.target.value - 1; render(); };
$('#bPanel').onclick = () => { $('#panel').classList.toggle('show'); ui(); };
$('#bMenu').onclick = () => { $('#drawer').classList.toggle('show'); ui(); };
$('#bMode').onclick = () => { if (!S.doc) { S.two = !S.two; ui(); return; } const pos = S.meta.pos; S.two = !S.two; relayout(pos); };
$('#bBm').onclick = () => {
  if (!S.doc) return; const p = S.cur;
  if (S.bmPages.has(p)) S.meta.bm = S.meta.bm.filter(x => pageOfPos(x) !== p); else S.meta.bm.push(posOfPage(p));
  bmPages(); saveMetaSoon(); render();
};
const MSG = { hi: 'Subrayar: mantén presionada una palabra y arrastra para elegir el texto', note: 'Nota: toca la hoja donde quieras escribir', pen: 'Lápiz: dibuja sobre la hoja' };
[['Hi', 'hi'], ['Note', 'note'], ['Pen', 'pen']].forEach(([b, k]) => $('#b' + b).onclick = () => {
  S.tool = S.tool === k ? null : k; render();
  toast(S.tool ? MSG[k] + ' (toca de nuevo para desactivar)' : 'Herramienta desactivada', 2500);
});
$('#bUndo').onclick = () => { const f = UNDO.pop(); if (f) { f(); saveMetaSoon(); } else toast('No hay nada que deshacer'); };
[['rBri', 'bri'], ['rWarm', 'warm'], ['rCon', 'con']].forEach(([id, p]) => $('#' + id).oninput = e => { S[p] = +e.target.value; S.manual = true; sync(); });
$('#rFs').oninput = e => { S.fs = +e.target.value; document.documentElement.style.setProperty('--fs', S.fs + 'px'); };
let ADJ = { rBri: ['Brillo', '%'], rWarm: ['Calidez', '%'], rCon: ['Contraste', '%'], rFs: ['Letra', ' px'] }, adjCur = 'rBri';
function adjShow() {
  Object.keys(ADJ).forEach(id => $('#' + id).classList.toggle('cur', id === adjCur));
  $$('.adjs button').forEach(b => b.classList.toggle('on', b.dataset.adj === adjCur));
  $('#adjname').textContent = ADJ[adjCur][0]; $('#adjval').textContent = $('#' + adjCur).value + ADJ[adjCur][1];
}
$$('.adjs button').forEach(b => b.onclick = () => { adjCur = b.dataset.adj; adjShow(); });
$('#adjbox').addEventListener('input', adjShow);
$('#bClose').onclick = $('#adjOk').onclick = () => setMore(false);
adjShow();
$('#rFs').onchange = () => { sync(); if (S.doc && S.doc.kind === 'reflow') relayout(S.meta.pos); };
const look = () => ({ prof: S.prof, bri: S.bri, warm: S.warm, con: S.con, fs: S.fs });
$('#sDoc').onclick = () => { if (!S.meta) return toast('Abre un archivo primero.'); S.meta.profile = look(); saveMetaSoon(); toast('Luz guardada para este documento'); };
$('#sType').onclick = () => { if (!S.doc) return toast('Abre un archivo primero.'); CFG.def[S.doc.type] = look(); saveCfg(); toast('Luz guardada para todos los ' + ({ pdf: 'PDF', docx: 'Word', epub: 'EPUB' }[S.doc.type])); };
$('#sAll').onclick = () => { CFG.def._ = look(); CFG.prof = S.prof; CFG.fs = S.fs; saveCfg(); toast('Luz guardada para todos los documentos'); };
$('#sAuto').value = CFG.auto; $('#sAuto').onchange = e => { CFG.auto = e.target.value; saveCfg(); S.manual = false; autoCheck(); };
$('#sBreak').value = String(CFG.breakMin);
function setMore(v) {
  $('#hmore').classList.toggle('hide', !v); $('#bMore').textContent = (v ? '⌃' : '⌄') + ' Opciones'; $('#bMore').classList.toggle('on', v);
  if (!v) { $('#panel').classList.remove('show'); $('#readbar').classList.remove('show'); } ui();
}
$('#bMore').onclick = () => setMore($('#hmore').classList.contains('hide'));
if (innerWidth <= 760) { $('#hmore').classList.add('hide'); $('#bMore').textContent = '⌄ Opciones'; } else $('#bMore').classList.add('on');

// ---------- inicio, biblioteca y archivos ----------
async function showHome() {
  $('#home').classList.add('show'); const r = $('#recent'); r.innerHTML = '';
  let lib = []; try { lib = (await store.all('lib')).sort((a, b) => b.opened - a.opened).slice(0, 6); } catch (e) {}
  if (lib.length) r.innerHTML = '<p class="small">Seguir leyendo</p>' + lib.map(x => `<div class="it" data-lib="${esc(x.id)}"><div class="tx">${typeIcon(x.type)} ${esc(x.name)}<small>${x.pct || 0}% leído</small></div></div>`).join('');
}
$('#recent').addEventListener('click', e => { const it = e.target.closest('.it'); if (it) openFromLib(it.dataset.lib); });
$('#bOpenBig').onclick = () => $('#file').click();
$('#file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) openFile(f); };
$('#fileImp').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f && S.doc) importMarks(f); };
['dragover', 'drop'].forEach(ev => $('#stage').addEventListener(ev, e => {
  e.preventDefault(); if (ev === 'drop' && e.dataTransfer.files[0]) openFile(e.dataTransfer.files[0]);
}));
if ('launchQueue' in window) launchQueue.setConsumer(async p => { if (p.files && p.files[0]) openFile(await p.files[0].getFile()); });
let rzT;
new ResizeObserver(() => {
  if (!S.doc) return; clearTimeout(rzT);
  rzT = setTimeout(() => {
    const sp = $('#spread'); const w = Math.floor(S.two ? sp.clientWidth / 2 : sp.clientWidth), h = Math.floor(sp.clientHeight);
    if (Math.abs(w - S.fw) > 2 || Math.abs(h - S.fh) > 2) relayout(S.meta.pos);
  }, 200);
}).observe($('#stage'));


// ---------- respaldo completo ----------
const fmtDate = t => t ? new Date(t).toLocaleDateString('es-CL', { day: 'numeric', month: 'long', year: 'numeric' }) : 'nunca';
if (window.CL_MANT) window.CL_MANT.backup = () => fullBackup();
async function fullBackup() {
  try {
    await flushMeta();
    const cfg = Object.assign({}, CFG);
    const d = await bk.buildBackup(cfg);
    if (!d.lib.length && !d.meta.length) { toast('Aún no hay nada que respaldar.'); return; }
    const day = new Date().toISOString().slice(0, 10);
    const r = await CLGuardar.guardar(new Blob([JSON.stringify(d)], { type: 'application/json' }), `lumilibro-respaldo-${day}.json`, { titulo: 'Respaldo Lumilibro' });
    if (r === 'cancelado') { toast(CLGuardar.mensaje(r)); return; }
    CFG.lastBackup = Date.now(); saveCfg(); hideBanner(); refreshInfo();
    toast(CLGuardar.mensaje(r) + ' No está cifrado: guárdalo en un lugar privado.', 5500);
  } catch (e) { toast('No pude crear el respaldo: ' + e.message, 5000); }
}
async function restoreFull(file) {
  try {
    const r = await bk.restoreBackup(file, CFG);
    if (r.cfg && r.cfg.def && typeof r.cfg.def === 'object') for (const k of ['pdf', 'docx', 'epub', '_']) if (!CFG.def[k] && r.cfg.def[k] && PROF[r.cfg.def[k].prof]) CFG.def[k] = r.cfg.def[k];
    saveCfg(); drawer();
    toast(`Restaurado: ${r.nl} documento(s) nuevos y marcas de ${r.nm}. Para leer un archivo, ábrelo de nuevo.`, 6500);
  } catch (e) { toast(e.message || 'No pude leer ese respaldo.', 5000); }
}
$('#fileBk').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) restoreFull(f); };
function hideBanner() { $('#bkBanner').classList.remove('show'); }
async function checkBackupReminder() {
  if (!CFG.since) { CFG.since = Date.now(); saveCfg(); }
  let n = 0; try { n = (await store.all('lib')).length; } catch (e) {}
  const last = CFG.lastBackup || CFG.since, days = Math.floor((Date.now() - last) / 864e5);
  if (!n || days < 7 || Date.now() < CFG.bkSnooze) return;
  $('#bkTxt').textContent = CFG.lastBackup ? `Hace ${days} días que no respaldas tus marcas.` : 'Aún no has respaldado tus marcas y biblioteca.';
  $('#bkBanner').classList.add('show');
}
$('#bkNow').onclick = fullBackup;
$('#bkLater').onclick = () => { CFG.bkSnooze = Date.now() + 864e5; saveCfg(); hideBanner(); };

// ---------- información, seguridad y PIN ----------
function refreshInfo() {
  $('#infoPersist').textContent = 'Protección contra borrado automático del navegador: ' + (S.persisted === true ? 'activa.' : S.persisted === false ? 'no concedida (haz respaldos con frecuencia).' : 'no disponible en este navegador.');
  $('#infoBackup').textContent = 'Último respaldo completo: ' + fmtDate(CFG.lastBackup) + '.';
  $('#infoVer').textContent = 'Versión 1.2';
  const r = $('#pinRow'); r.textContent = '';
  const mk = (t, f) => { const b = el('button'); b.textContent = t; b.onclick = f; r.append(b); };
  if (lock.hasPin()) { mk('Cambiar PIN', () => pinDialog('change')); mk('Quitar PIN', () => pinDialog('remove')); }
  else mk('Activar PIN', () => pinDialog('set'));
}
$('#bInfo').onclick = () => { bk.askPersist().then(v => { S.persisted = v; refreshInfo(); }); refreshInfo(); $('#info').classList.add('show'); };
$('#iClose').onclick = () => $('#info').classList.remove('show');
$('#info').addEventListener('click', e => { if (e.target.id === 'info') $('#info').classList.remove('show'); });
$('#iBk').onclick = fullBackup; $('#iRes').onclick = () => $('#fileBk').click();

let lockResolve = null;
function showLock(title, msg, { second = false, cancel = false, forgot = false, ok = 'Aceptar' } = {}) {
  $('#lkTitle').textContent = title; $('#lkMsg').textContent = msg; $('#lkPin').value = ''; $('#lkPin2').value = '';
  $('#lkPin2').style.display = second ? 'block' : 'none'; $('#lkCancel').style.display = cancel ? '' : 'none';
  $('#lkForgot').style.display = forgot ? '' : 'none'; $('#lkOk').textContent = ok;
  $('#lock').classList.add('show'); setTimeout(() => $('#lkPin').focus(), 50);
  return new Promise(res => { lockResolve = res; });
}
const closeLock = () => $('#lock').classList.remove('show');
$('#lkOk').onclick = () => lockResolve && lockResolve({ pin: $('#lkPin').value, pin2: $('#lkPin2').value });
$('#lkCancel').onclick = () => lockResolve && lockResolve(null);
$('#lkPin').addEventListener('keydown', e => { if (e.key === 'Enter') $('#lkOk').click(); });
$('#lkPin2').addEventListener('keydown', e => { if (e.key === 'Enter') $('#lkOk').click(); });
$('#lkForgot').onclick = async () => {
  if (!confirm('Olvidé mi PIN: esto BORRA todos los datos de Lumilibro en este equipo (archivos, marcas y ajustes). Solo hazlo si tienes un respaldo. ¿Continuar?')) return;
  if (!confirm('Última confirmación: se borrará todo y la app quedará como nueva.')) return;
  try { indexedDB.deleteDatabase('lumilibro'); Object.keys(localStorage).filter(k => k.startsWith('lumilibro:')).forEach(k => localStorage.removeItem(k)); } catch (e) {}
  setTimeout(() => location.reload(), 400);
};
async function askCurrentPin(title, cancel) {
  let note = 'Escribe tu PIN.';
  for (;;) {
    const r = await showLock(title, note, { cancel, forgot: true, ok: 'Entrar' });
    if (!r) { closeLock(); return false; }
    const c = await lock.checkPin(r.pin);
    if (c === true) { closeLock(); return true; }
    note = c && c.wait ? `Demasiados intentos. Espera ${c.wait} s.` : 'PIN incorrecto.';
  }
}
async function pinDialog(mode) {
  if (mode === 'change' || mode === 'remove') { if (!(await askCurrentPin(mode === 'remove' ? 'Quitar PIN' : 'Cambiar PIN', true))) return; }
  if (mode === 'remove') { lock.removePin(); refreshInfo(); toast('PIN quitado'); return; }
  for (;;) {
    const r = await showLock('Nuevo PIN', 'De 4 a 8 números. Si lo olvidas, la única salida es borrar los datos de la app.', { second: true, cancel: true, ok: 'Guardar' });
    if (!r) { closeLock(); return; }
    if (!lock.validPin(r.pin)) { $('#lkMsg').textContent = 'El PIN debe tener de 4 a 8 números.'; continue; }
    if (r.pin !== r.pin2) { $('#lkMsg').textContent = 'Los dos PIN no coinciden.'; continue; }
    await lock.setPin(r.pin); closeLock(); lastActive = Date.now(); refreshInfo(); toast('PIN activado'); return;
  }
}
let hiddenAt = 0, lastActive = Date.now(), locking = false;
async function lockNow() {
  if (!lock.hasPin() || locking) return; locking = true;
  await askCurrentPin('Lumilibro bloqueado', false); locking = false; lastActive = Date.now();
}
addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenAt = Date.now();
  else if (hiddenAt && Date.now() - hiddenAt > 120000) lockNow();
});

(async function init() {
  sync(); ui(); setMore(!(innerWidth <= 760));
  if (lock.hasPin()) await lockNow();
  bk.askPersist().then(v => { S.persisted = v; });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  try {
    const inbox = await store.all('inbox');
    if (inbox.length) { for (const x of inbox) await store.del('inbox', x.k); await openFile(new File([inbox[0].blob], inbox[0].name)); return; }
  } catch (e) {}
  showHome(); checkBackupReminder();
})();
window.__lumi = { S, openFile, render, relayout, go, flip, CFG };
