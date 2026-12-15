// Lectura de PDF, Word (.docx) y EPUB.
import * as pdfjs from './lib/pdf.min.mjs';
pdfjs.GlobalWorkerOptions.workerSrc = new URL('./lib/pdf.worker.min.mjs', import.meta.url).href;

const loadScript = u => new Promise((res, rej) => {
  if (document.querySelector(`script[data-u="${u}"]`)) return res();
  const s = document.createElement('script');
  s.src = new URL(u, import.meta.url).href; s.dataset.u = u;
  s.onload = res; s.onerror = () => rej(new Error('No se pudo cargar ' + u));
  document.head.append(s);
});

// ---------- utilidades de texto ----------
export function textNodes(root) {
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), a = [];
  while (tw.nextNode()) a.push(tw.currentNode);
  return a;
}
export function locate(root, o) {
  let acc = 0; const ns = textNodes(root);
  for (const n of ns) { const l = n.nodeValue.length; if (o <= acc + l) return { node: n, idx: o - acc }; acc += l; }
  const n = ns[ns.length - 1];
  return n ? { node: n, idx: n.nodeValue.length } : null;
}
export function offsetOf(root, node, idx) {
  const r = document.createRange(); r.setStart(root, 0); r.setEnd(node, idx); return r.toString().length;
}
function wrapRange(rf, a, b, id) {
  if (b <= a) return;
  let acc = 0;
  for (const n of textNodes(rf)) {
    const l = n.nodeValue.length, s = Math.max(a - acc, 0), e = Math.min(b - acc, l);
    if (e > s) {
      let t = n; if (s > 0) t = n.splitText(s);
      if (e - s < t.nodeValue.length) t.splitText(e - s);
      const m = document.createElement('mark'); m.dataset.h = id;
      t.parentNode.insertBefore(m, t); m.append(t);
    }
    acc += l; if (acc >= b) break;
  }
}
function applyAnn(rf, ann) {
  for (const h of ann.hl) wrapRange(rf, h.a, h.b, h.id);
  for (const n of ann.notes) {
    const L = locate(rf, n.o); if (!L) continue;
    const pin = document.createElement('span'); pin.className = 'pin'; pin.dataset.id = n.id;
    const after = L.node.splitText(L.idx); L.node.parentNode.insertBefore(pin, after);
  }
}
function sizeRf(rf, iw, ih) {
  rf.style.cssText = `width:${iw}px;height:${ih}px;column-width:${iw}px;column-gap:0;column-fill:auto;`;
}
function measurer() {
  let m = document.getElementById('mz');
  if (!m) { m = document.createElement('div'); m.id = 'mz'; document.body.append(m); }
  return m;
}
function colAt(n, i, base, iw) {
  const r = document.createRange(); r.setStart(n, i); r.setEnd(n, Math.min(i + 1, n.nodeValue.length));
  const rc = r.getClientRects(); if (!rc.length) return null;
  return Math.floor((rc[0].left - base + 0.5) / iw);
}

// ---------- documentos de texto fluido (Word y EPUB) ----------
class Reflow {
  constructor(type, name, sections, toc) {
    this.kind = 'reflow'; this.type = type; this.name = name; this.sections = sections; this.toc = toc;
    this.cache = []; this._t = [];
    this.ann = () => ({ hl: [], notes: [] });
  }
  text(s) {
    if (this._t[s] == null) { const d = document.createElement('div'); d.innerHTML = this.sections[s].html; this._t[s] = d.textContent; }
    return this._t[s];
  }
  makeRf(s, withAnn) {
    const rf = document.createElement('div'); rf.className = 'rf'; rf.innerHTML = this.sections[s].html;
    if (withAnn) applyAnn(rf, this.ann(s));
    return rf;
  }
  section(s) { return this.cache[s] || (this.cache[s] = this.makeRf(s, true)); }
  invalidate(s) { this.cache[s] = null; }
  layout(iw, ih) {
    this.iw = iw; this.ih = ih; this.counts = []; this.start = []; let tot = 0;
    const mz = measurer();
    for (let s = 0; s < this.sections.length; s++) {
      const rf = this.makeRf(s, false); sizeRf(rf, iw, ih); mz.append(rf);
      const c = Math.max(1, Math.ceil((rf.scrollWidth - 1) / iw));
      this.start[s] = tot; this.counts[s] = c; tot += c; rf.remove();
    }
    this.total = tot; return tot;
  }
  where(page) {
    let s = 0;
    for (let i = 0; i < this.start.length; i++) if (this.start[i] <= page) s = i;
    return { s, k: page - this.start[s] };
  }
  pageToPos(page) {
    const { s, k } = this.where(page); if (k === 0) return { s, o: 0 };
    const rf = this.makeRf(s, false); sizeRf(rf, this.iw, this.ih);
    const mz = measurer(); mz.append(rf);
    const base = rf.getBoundingClientRect().left; let acc = 0, res = { s, o: 0 };
    for (const n of textNodes(rf)) {
      const l = n.nodeValue.length; if (!l) continue;
      const cEnd = colAt(n, l - 1, base, this.iw);
      if (cEnd != null && cEnd < k) { acc += l; continue; }
      let lo = 0, hi = l - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1, c = colAt(n, mid, base, this.iw);
        if (c == null) { lo = mid + 1; continue; }
        if (c >= k) hi = mid; else lo = mid + 1;
      }
      res = { s, o: acc + lo }; break;
    }
    rf.remove(); return res;
  }
  posToPage(pos) {
    const { s, o } = pos; if (!o) return this.start[s];
    const rf = this.makeRf(s, false); sizeRf(rf, this.iw, this.ih);
    measurer().append(rf);
    const base = rf.getBoundingClientRect().left, L = locate(rf, o); let col = 0;
    if (L) { const c = colAt(L.node, Math.min(L.idx, Math.max(0, L.node.nodeValue.length - 1)), base, this.iw); if (c != null) col = c; }
    rf.remove();
    return this.start[s] + Math.max(0, Math.min(col, this.counts[s] - 1));
  }
  posToPages(list) {
    const by = {}; list.forEach((p, i) => (by[p.s] = by[p.s] || []).push([p.o, i]));
    const out = new Array(list.length).fill(0);
    for (const s of Object.keys(by)) {
      const rf = this.makeRf(+s, false); sizeRf(rf, this.iw, this.ih); measurer().append(rf);
      const base = rf.getBoundingClientRect().left;
      for (const [o, i] of by[s]) {
        let col = 0; if (o) { const L = locate(rf, o); if (L) { const c = colAt(L.node, Math.min(L.idx, Math.max(0, L.node.nodeValue.length - 1)), base, this.iw); if (c != null) col = c; } }
        out[i] = this.start[+s] + Math.max(0, Math.min(col, this.counts[+s] - 1));
      }
      rf.remove();
    }
    return out;
  }
  offsetOfId(s, id) {
    const rf = this.makeRf(s, false); const t = rf.querySelector('[id="' + String(id).replace(/"/g, '\\"') + '"]');
    if (!t) return 0; return offsetOf(rf, t, 0);
  }
  async outline() { return this.toc.map(t => ({ t: t.t, l: t.l, pos: { s: t.s, o: this.offsetOfId(t.s, t.id) } })); }
  pageLabel(pos) { return this.posToPage(pos) + 1; }
}

// ---------- PDF ----------
class PdfDoc {
  constructor(pdf, name) {
    this.pdf = pdf; this.name = name; this.type = 'pdf'; this.kind = 'fixed'; this.pageCount = pdf.numPages;
    this.pages = []; this.texts = []; this.bm = new Map();
  }
  async init() { const p = await this.page(0); const v = p.getViewport({ scale: 1 }); this.aspect = v.width / v.height; }
  async page(i) { return this.pages[i] || (this.pages[i] = await this.pdf.getPage(i + 1)); }
  async bitmap(i, w, h) {
    const key = i + '|' + w + 'x' + h;
    if (this.bm.has(key)) { const v = this.bm.get(key); this.bm.delete(key); this.bm.set(key, v); return v; }
    const p = await this.page(i), v0 = p.getViewport({ scale: 1 });
    const s = Math.min(w / v0.width, h / v0.height), dpr = Math.min(2, window.devicePixelRatio || 1);
    const v = p.getViewport({ scale: s * dpr });
    const c = document.createElement('canvas'); c.width = Math.floor(v.width); c.height = Math.floor(v.height);
    await p.render({ canvasContext: c.getContext('2d'), viewport: v }).promise;
    const out = { c, w: Math.round(v0.width * s), h: Math.round(v0.height * s), scale: s };
    this.bm.set(key, out);
    while (this.bm.size > 14) this.bm.delete(this.bm.keys().next().value);
    return out;
  }
  async textContent(i) { return this.texts[i] || (this.texts[i] = (await this.page(i)).getTextContent()); }
  async pageText(i) { const t = await this.textContent(i); return t.items.map(x => x.str).join(' '); }
  async textLayer(i, container, scale) {
    const p = await this.page(i), tc = await this.textContent(i);
    container.style.setProperty('--scale-factor', scale);
    const tl = new pdfjs.TextLayer({ textContentSource: tc, container, viewport: p.getViewport({ scale }) });
    await tl.render();
  }
  async outline() {
    const o = await this.pdf.getOutline(); if (!o) return [];
    const out = [];
    const walk = async (items, l) => {
      for (const it of items) {
        let pg = null;
        try { let d = it.dest; if (typeof d === 'string') d = await this.pdf.getDestination(d); if (d) pg = await this.pdf.getPageIndex(d[0]); } catch (e) {}
        if (pg != null) out.push({ t: it.title, l, pos: pg });
        if (it.items && it.items.length) await walk(it.items, l + 1);
      }
    };
    await walk(o, 0); return out;
  }
}

// ---------- Word ----------
const BAD = 'script,style,link,meta,iframe,object,embed,svg,form,input,button,video,audio';
function cleanNode(root, keepAttrs) {
  root.querySelectorAll(BAD).forEach(n => n.remove());
  root.querySelectorAll('*').forEach(n => {
    for (const a of [...n.attributes]) if (!keepAttrs.includes(a.name)) n.removeAttribute(a.name);
  });
}
async function loadDocx(buf, name) {
  await loadScript('./lib/mammoth.browser.min.js');
  const r = await window.mammoth.convertToHtml({ arrayBuffer: buf });
  const d = new DOMParser().parseFromString('<body>' + r.value + '</body>', 'text/html');
  cleanNode(d.body, ['src', 'alt', 'colspan', 'rowspan', 'id']);
  const toc = []; let n = 0;
  d.body.querySelectorAll('h1,h2,h3,h4').forEach(h => {
    const t = h.textContent.trim(); if (!t) return;
    const id = 'lbh' + (n++); h.id = id; toc.push({ t, l: Math.max(0, +h.tagName[1] - 1), s: 0, id });
  });
  if (!d.body.textContent.trim() && !d.body.querySelector('img')) throw new Error('El documento está vacío o no se pudo leer.');
  return new Reflow('docx', name, [{ html: d.body.innerHTML, title: name }], toc);
}

// ---------- EPUB ----------
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' };
const resolve = (base, rel) => decodeURIComponent(new URL(rel, 'http://x/' + base).pathname.slice(1));
async function loadEpub(buf, name) {
  await loadScript('./lib/jszip.min.js');
  const zip = await window.JSZip.loadAsync(buf);
  const rd = async p => { const f = zip.file(p); return f ? f.async('string') : null; };
  const xml = s => new DOMParser().parseFromString(s, 'application/xml');
  const cont = await rd('META-INF/container.xml'); if (!cont) throw new Error('Este EPUB no tiene container.xml.');
  const opfPath = xml(cont).querySelector('rootfile').getAttribute('full-path');
  const opf = xml(await rd(opfPath));
  const dir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
  const man = {};
  opf.querySelectorAll('manifest > item').forEach(i => man[i.getAttribute('id')] = { href: resolve(dir, i.getAttribute('href')), type: i.getAttribute('media-type'), props: i.getAttribute('properties') || '' });
  const spine = [...opf.querySelectorAll('spine > itemref')].map(i => man[i.getAttribute('idref')]).filter(Boolean);
  const urls = {};
  const imgUrl = async path => {
    if (urls[path]) return urls[path];
    const f = zip.file(path); if (!f) return null;
    const ext = path.split('.').pop().toLowerCase();
    const b = await f.async('blob');
    return urls[path] = URL.createObjectURL(new Blob([b], { type: MIME[ext] || 'application/octet-stream' }));
  };
  const sections = [], pathToIdx = {};
  for (const it of spine) {
    const html = await rd(it.href); if (!html) continue;
    const d = new DOMParser().parseFromString(html, 'text/html'); const body = d.body; if (!body) continue;
    const cdir = it.href.includes('/') ? it.href.slice(0, it.href.lastIndexOf('/') + 1) : '';
    for (const im of [...body.querySelectorAll('img')]) {
      const src = im.getAttribute('src'); const u = src && !/^(data:|https?:)/.test(src) ? await imgUrl(resolve(cdir, src)) : null;
      if (u) im.setAttribute('src', u); else im.remove();
    }
    cleanNode(body, ['src', 'alt', 'colspan', 'rowspan', 'id']);
    if (!body.textContent.trim() && !body.querySelector('img')) continue;
    const h = body.querySelector('h1,h2,h3');
    pathToIdx[it.href] = sections.length;
    sections.push({ html: body.innerHTML, title: h ? h.textContent.trim() : 'Sección ' + (sections.length + 1) });
  }
  if (!sections.length) throw new Error('No encontré texto en este EPUB.');
  // índice
  let toc = [];
  const navItem = Object.values(man).find(m => m.props.split(' ').includes('nav'));
  const ncx = Object.values(man).find(m => m.type === 'application/x-dtbncx+xml');
  const target = (base, src) => {
    const [p, frag] = src.split('#'); const path = p ? resolve(base, p) : base;
    return pathToIdx[path] != null ? { s: pathToIdx[path], id: frag || '' } : null;
  };
  try {
    if (navItem) {
      const nd = new DOMParser().parseFromString(await rd(navItem.href), 'text/html');
      const nb = navItem.href.includes('/') ? navItem.href.slice(0, navItem.href.lastIndexOf('/') + 1) : '';
      const nav = nd.querySelector('nav[epub\\:type~="toc"]') || nd.querySelector('nav');
      const walk = (ol, l) => {
        if (!ol) return;
        [...ol.children].forEach(li => {
          const a = li.querySelector(':scope > a, :scope > span');
          if (a) { const hr = a.getAttribute('href'); const tg = hr && target(nb, hr); if (tg) toc.push({ t: a.textContent.trim(), l, ...tg }); }
          walk(li.querySelector(':scope > ol'), l + 1);
        });
      };
      if (nav) walk(nav.querySelector('ol'), 0);
    } else if (ncx) {
      const nx = xml(await rd(ncx.href));
      const nb = ncx.href.includes('/') ? ncx.href.slice(0, ncx.href.lastIndexOf('/') + 1) : '';
      const walk = (parent, l) => [...parent.children].filter(c => c.localName === 'navPoint').forEach(p => {
        const lab = p.querySelector(':scope > navLabel > text'), ct = p.querySelector(':scope > content');
        const tg = ct && target(nb, ct.getAttribute('src'));
        if (lab && tg) toc.push({ t: lab.textContent.trim(), l, ...tg });
        walk(p, l + 1);
      });
      const nm = nx.querySelector('navMap'); if (nm) walk(nm, 0);
    }
  } catch (e) { toc = []; }
  if (!toc.length) toc = sections.map((s, i) => ({ t: s.title, l: 0, s: i, id: '' })).filter((t, i) => sections.length > 1);
  return new Reflow('epub', name, sections, toc);
}

// ---------- entrada ----------
export async function openDoc(type, buf, name) {
  if (type === 'pdf') {
    let pdf;
    try { pdf = await pdfjs.getDocument({ data: new Uint8Array(buf.slice(0)), isEvalSupported: false, enableXfa: false }).promise; }
    catch (e) {
      if (e && e.name === 'PasswordException') throw new Error('Este PDF tiene clave. Por ahora no puedo abrirlo.');
      throw new Error('No pude leer este PDF.');
    }
    const d = new PdfDoc(pdf, name); await d.init(); return d;
  }
  if (type === 'docx') return loadDocx(buf, name);
  if (type === 'epub') return loadEpub(buf, name);
  throw new Error('Formato no compatible.');
}
