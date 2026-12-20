/* Mantenimiento de la app (mismo archivo en todas las apps de LuiLab).
   - "Actualizar app": borra SOLO los cachés de esta app (prefijo propio), desregistra SU service worker y recarga.
     No toca localStorage ni IndexedDB.
   - "Borrar datos de esta app": borra SOLO las claves propias (y, si lo pides, las medidas compartidas).
   Todas las apps viven en cluimi14.github.io (mismo origen): por eso aquí nunca se recorre "todo" el almacenamiento,
   solo lo que coincide con la configuración de cada app (window.CL_MANT). */
(function (root) {
  'use strict';
  var SHARED_PREFIX = 'cl_medidas_v1';

  function keysOf(ls) { var a = [], i; try { for (i = 0; i < ls.length; i++) a.push(ls.key(i)); } catch (e) {} return a; }
  function starts(k, list) { for (var i = 0; i < (list || []).length; i++) if (k.indexOf(list[i]) === 0) return true; return false; }
  function has(list, k) { return (list || []).indexOf(k) >= 0; }

  /* Claves de localStorage que se borrarían. Nunca incluye las de otras apps. */
  function claves(cfg, ls, conCompartidas) {
    return keysOf(ls).filter(function (k) {
      if (!k) return false;
      if (has(cfg.keep, k)) return false;
      if (conCompartidas && k.indexOf(SHARED_PREFIX) === 0) return true;
      if (k.indexOf(SHARED_PREFIX) === 0) return false;
      return has(cfg.keys, k) || starts(k, cfg.prefixes);
    });
  }

  var ASSET = /\.(html|js|css|json|webmanifest)(\?.*)?$/i;

  /* Actualizar: primero comprueba que hay red; solo entonces borra cachés propios. */
  function actualizar(cfg, env) {
    var nav = env.nav, c = env.caches;
    if (nav && nav.onLine === false) return Promise.resolve({ ok: false, msg: 'Sin internet. No borré nada; vuelve a intentar con conexión.' });
    return env.fetch(env.loc.href, { cache: 'reload' }).then(function (r) {
      if (!r || !r.ok) throw new Error('red');
      var borrados = 0;
      return (c ? c.keys() : Promise.resolve([])).then(function (names) {
        var mine = names.filter(function (n) { return n.indexOf(cfg.cache) === 0; });
        return mine.reduce(function (p, n) {
          return p.then(function () { return c.open(n); }).then(function (ch) { return ch.keys(); }).then(function (reqs) {
            var urls = reqs.map(function (q) { return q.url; }).filter(function (u) { return ASSET.test(u); });
            return c.delete(n).then(function () { borrados++; return Promise.all(urls.map(function (u) { return env.fetch(u, { cache: 'reload' }).catch(function () {}); })); });
          });
        }, Promise.resolve());
      }).then(function () {
        return nav && nav.serviceWorker && nav.serviceWorker.getRegistration ? nav.serviceWorker.getRegistration() : null;
      }).then(function (reg) { return reg ? reg.unregister() : null; }).then(function () { return { ok: true, cachesBorrados: borrados }; });
    }).catch(function () { return { ok: false, msg: 'No pude conectar. No borré nada.' }; });
  }

  function delDb(idb, name) {
    return new Promise(function (res) {
      var done = false, fin = function () { if (!done) { done = true; res(); } };
      try { var q = idb.deleteDatabase(name); q.onsuccess = fin; q.onerror = fin; q.onblocked = function () { setTimeout(fin, 800); }; } catch (e) { fin(); }
      setTimeout(fin, 2500);
    });
  }

  /* Borrar: solo claves propias + bases IndexedDB propias. */
  function borrar(cfg, env, conCompartidas) {
    var ls = env.ls, ks = claves(cfg, ls, !!conCompartidas);
    if (env.congelar) env.congelar(); /* evita que la app vuelva a guardar su estado en memoria antes de recargar */
    ks.forEach(function (k) { try { ls.removeItem(k); } catch (e) {} });
    return Promise.all((cfg.idb || []).map(function (n) { return delDb(env.indexedDB, n); })).then(function () { return { ok: true, claves: ks.length }; });
  }

  /* ---------- Interfaz ---------- */
  var CSS = '.clm{margin:14px 0;padding:14px;border:1px solid rgba(128,128,128,.35);border-radius:14px}' +
    '.clm h3{margin:0 0 6px;font-size:16px}.clm p{margin:6px 0;font-size:14px;line-height:1.35}' +
    '.clm button{display:block;width:100%;min-height:44px;margin:8px 0;padding:10px 14px;border-radius:12px;border:1px solid rgba(128,128,128,.5);background:transparent;color:inherit;font:inherit;font-size:15px;cursor:pointer}' +
    '.clm button.clm-rojo{border-color:#c0392b;color:#c0392b}.clm button.clm-rojo-s{background:#c0392b;border-color:#c0392b;color:#fff;font-weight:600}' +
    '.clm .clm-box{margin-top:10px;padding:12px;border:2px solid #c0392b;border-radius:12px}.clm .clm-msg{min-height:18px;font-size:14px}' +
    '.clm label{display:flex;gap:8px;align-items:flex-start;font-size:14px;margin:8px 0}.clm label input{margin-top:3px}';

  function el(doc, tag, attrs, text) { var e = doc.createElement(tag); for (var k in (attrs || {})) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; return e; }

  var ST = { conf: false, shared: false, msg: '' }; /* sobrevive a que la app redibuje la pantalla */

  function montar(host, cfg, env) {
    var doc = host.ownerDocument || root.document;
    if (!doc.getElementById('clm-css')) { var st = el(doc, 'style', { id: 'clm-css' }, CSS); (doc.head || doc.documentElement).appendChild(st); }
    host.textContent = '';
    var box = el(doc, 'section', { 'class': 'clm', 'aria-label': 'Mantenimiento de la app' });
    box.appendChild(el(doc, 'h3', {}, 'Mantenimiento de ' + cfg.label));
    box.appendChild(el(doc, 'p', {}, 'Solo afecta a esta app. Tus otras apps no se tocan.'));
    var msg = el(doc, 'p', { 'class': 'clm-msg', role: 'status', 'aria-live': 'polite' }, ST.msg);
    var bUpd = el(doc, 'button', { type: 'button' }, '🔄 Actualizar app (conserva tus datos)');
    box.appendChild(el(doc, 'p', {}, 'Si no ves los cambios nuevos, toca “Actualizar app”. Borra solo el caché de esta app y no toca tus datos.'));
    box.appendChild(bUpd);
    var bDel = el(doc, 'button', { type: 'button', 'class': 'clm-rojo' }, '🗑 Borrar datos de esta app');
    box.appendChild(bDel);
    var conf = el(doc, 'div', { 'class': 'clm-box' }); conf.hidden = !ST.conf; bDel.hidden = ST.conf;
    conf.appendChild(el(doc, 'p', {}, '⚠ Se borrarán TODOS los datos de ' + cfg.label + ' en este dispositivo. No se puede deshacer.'));
    if (cfg.aviso) conf.appendChild(el(doc, 'p', {}, cfg.aviso));
    if (cfg.backup && (!cfg.puedeBackup || cfg.puedeBackup())) { var bBk = el(doc, 'button', { type: 'button' }, '⬇ Descargar respaldo ahora'); conf.appendChild(bBk); bBk.onclick = function () { try { cfg.backup(); } catch (e) { msg.textContent = 'No pude crear el respaldo.'; } }; }
    var chk = null;
    if (cfg.shared) {
      var lb = el(doc, 'label'); chk = el(doc, 'input', { type: 'checkbox' }); chk.checked = ST.shared; chk.onchange = function () { ST.shared = chk.checked; }; lb.appendChild(chk);
      lb.appendChild(el(doc, 'span', {}, 'Borrar también peso, medidas y datos personales compartidos (afecta a Mi rutina, AyuNova y Gramo a Gramo)'));
      conf.appendChild(lb);
    }
    var bOk = el(doc, 'button', { type: 'button', 'class': 'clm-rojo-s' }, 'Confirmar: borrar todo');
    var bNo = el(doc, 'button', { type: 'button' }, 'Cancelar');
    conf.appendChild(bOk); conf.appendChild(bNo);
    box.appendChild(conf); box.appendChild(msg); host.appendChild(box);

    bUpd.onclick = function () {
      bUpd.disabled = true; msg.textContent = ST.msg = 'Buscando actualización… tus datos no se tocan.';
      actualizar(cfg, env).then(function (r) {
        if (r.ok) { msg.textContent = ST.msg = 'Listo. Recargando con la versión nueva…'; setTimeout(function () { env.loc.reload(); }, 600); }
        else { msg.textContent = ST.msg = r.msg; bUpd.disabled = false; }
      });
    };
    bDel.onclick = function () { ST.conf = true; conf.hidden = false; bDel.hidden = true; msg.textContent = ST.msg = ''; };
    bNo.onclick = function () { ST.conf = false; ST.shared = false; conf.hidden = true; bDel.hidden = false; };
    bOk.onclick = function () {
      bOk.disabled = true; msg.textContent = ST.msg = 'Borrando…';
      borrar(cfg, env, chk && chk.checked).then(function () { msg.textContent = ST.msg = 'Datos borrados. Recargando…'; setTimeout(function () { env.loc.reload(); }, 500); });
    };
  }

  function entorno() {
    return {
      ls: root.localStorage, caches: root.caches, indexedDB: root.indexedDB, nav: root.navigator, loc: root.location,
      fetch: function (u, o) { return root.fetch(u, o); },
      congelar: function () { try { root.Storage.prototype.setItem = function () {}; } catch (e) {} }
    };
  }

  /* Monta la tarjeta en cualquier <div id="clm-host"> que la app dibuje (sirve aunque la app redibuje todo). */
  function auto(cfg) {
    var doc = root.document, env = entorno(), pend = false;
    function revisar() {
      pend = false;
      var h = doc.getElementById('clm-host');
      if (h && !h.firstChild) montar(h, cfg, env);
    }
    function programar() { if (pend) return; pend = true; (root.requestAnimationFrame || root.setTimeout)(revisar); }
    function iniciar() { revisar(); try { new root.MutationObserver(programar).observe(doc.body, { childList: true, subtree: true }); } catch (e) {} }
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', iniciar); else iniciar();
  }

  var api = { auto: function (cfg) { auto(cfg || root.CL_MANT); }, claves: claves, actualizar: actualizar, borrar: borrar, SHARED_PREFIX: SHARED_PREFIX, montar: function (host, cfg) { montar(host, cfg || root.CL_MANT, entorno()); } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.CLMant = api;
})(typeof window !== 'undefined' ? window : globalThis);
