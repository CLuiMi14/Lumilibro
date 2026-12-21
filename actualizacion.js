/* Aviso de actualización (mismo archivo en todas las apps de LuiLab).
   Muestra un aviso verde discreto SOLO cuando el service worker detecta una versión nueva de la app.
   Al tocarlo, la app se recarga con la versión nueva. No borra ni toca datos (localStorage / IndexedDB). */
(function (root) {
  'use strict';
  var TXT = 'Hay una actualización, tocar para actualizar';
  var TXT_OCUPADO = 'Actualizando…';
  var CADA = 30 * 60 * 1000; // revisa si hay versión nueva cada 30 min mientras la app está abierta

  function iniciar(env) {
    var nav = env.nav, doc = env.doc;
    var sw = nav && nav.serviceWorker;
    if (!sw || !doc) return null;
    var st = { habia: !!sw.controller, avisado: false, recargando: false, reg: null, el: null, mirados: [] };
    var setT = env.setTimeout || setTimeout;

    function recargar() { try { env.reload(); } catch (e) {} }

    function mostrar() {
      if (st.el) return;
      var b = doc.createElement('button');
      b.type = 'button';
      b.id = 'cl-act';
      b.setAttribute('role', 'status');
      b.setAttribute('aria-live', 'polite');
      b.textContent = '↻ ' + TXT;
      b.style.cssText = 'position:fixed;z-index:2147483000;left:50%;transform:translateX(-50%);' +
        'top:calc(env(safe-area-inset-top,0px) + 8px);width:max-content;max-width:calc(100vw - 104px);' +
        'min-height:40px;padding:8px 14px;border:0;border-radius:12px;background:#1E7B4F;color:#fff;' +
        'font:600 14px/1.25 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;text-align:center;' +
        'box-shadow:0 2px 10px rgba(0,0,0,.25);cursor:pointer;-webkit-tap-highlight-color:transparent';
      b.onclick = aplicar;
      st.el = b;
      (doc.body || doc.documentElement).appendChild(b);
    }

    function avisar() {
      if (st.avisado) return;
      st.avisado = true;
      mostrar();
    }

    function aplicar() {
      if (st.recargando) return;
      st.recargando = true;
      if (st.el) { st.el.textContent = TXT_OCUPADO; st.el.disabled = true; }
      var w = st.reg && st.reg.waiting;
      if (w) { // versión nueva esperando: se activa y al tomar el control se recarga
        try { w.postMessage({ type: 'SKIP_WAITING' }); } catch (e) {}
        setT(recargar, 3000); // por si el navegador no avisa el cambio
      } else recargar(); // ya está activa: basta con recargar
    }

    sw.addEventListener('controllerchange', function () {
      if (st.recargando) { recargar(); return; }
      if (st.habia) avisar(); // antes había una versión: la que corre ahora es vieja
      st.habia = true;
    });

    function mirar(reg) {
      if (!reg || st.mirados.indexOf(reg) >= 0) return;
      st.mirados.push(reg);
      st.reg = reg;
      if (reg.waiting && sw.controller) avisar();
      reg.addEventListener('updatefound', function () {
        var nw = reg.installing;
        if (!nw) return;
        nw.addEventListener('statechange', function () {
          if (nw.state === 'installed' && sw.controller) avisar();
        });
      });
    }

    function buscar() {
      try {
        var p = sw.getRegistration();
        if (p && p.then) p.then(mirar, function () {});
      } catch (e) {}
    }
    function revisar() { try { if (st.reg) { var p = st.reg.update(); if (p && p.catch) p.catch(function () {}); } } catch (e) {} }

    buscar(); setT(buscar, 3000); setT(buscar, 10000); // la app registra su sw al cargar: se reintenta
    if (env.win && env.win.addEventListener) {
      env.win.addEventListener('online', revisar);
      doc.addEventListener('visibilitychange', function () { if (doc.visibilityState === 'visible') revisar(); });
      if (env.setInterval) env.setInterval(revisar, CADA);
    }
    st.avisar = avisar; st.aplicar = aplicar; st.revisar = revisar;
    return st;
  }

  var api = { iniciar: iniciar, TXT: TXT };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    root.CLAct = api;
    if (root.navigator && root.document) {
      root.CLAct.estado = iniciar({
        nav: root.navigator, doc: root.document, win: root,
        reload: function () { root.location.reload(); },
        setTimeout: function (f, ms) { return root.setTimeout(f, ms); },
        setInterval: function (f, ms) { return root.setInterval(f, ms); }
      });
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
