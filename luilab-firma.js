/* LuiLab · firma animada (láser verde en piedra), tamaño chico, 1,5 s. Común a todas las apps.
   PWA instalada: repite la pantalla de inicio (ícono y nombre) con la firma debajo del ícono.
   Solo al abrir la app desde cerrada. Tocar la salta. Con "reducir movimiento" sale quieta y breve.
   Se configura en la etiqueta: data-icono, data-fondo, data-nombre (sin data-icono sale solo la placa). */
(function () {
  'use strict';
  var yo = document.currentScript, cfg = (yo && yo.dataset) || {};
  var icono = cfg.icono, fondo = cfg.fondo || '#f6f5f1';
  if (icono && !cfg.siempre) {
    var instalada = window.navigator.standalone === true ||
      (window.matchMedia && matchMedia('(display-mode: standalone), (display-mode: fullscreen), (display-mode: minimal-ui)').matches);
    if (!instalada) return; // en una pestaña del navegador no hay pantalla de ícono
  }
  var CLAVE = 'll_firma_vista:' + location.pathname.replace(/[^\/]*$/, '');
  try { if (sessionStorage.getItem(CLAVE)) return; sessionStorage.setItem(CLAVE, '1'); } catch (e) { }
  var quieto = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var h = fondo.replace('#', '');
  var oscuro = h.length === 6 && (0.299 * parseInt(h.slice(0, 2), 16) + 0.587 * parseInt(h.slice(2, 4), 16) + 0.114 * parseInt(h.slice(4), 16)) < 128;
  var k = 1.5 / 3.25, S = 0.1; // k escala la animación completa a 1,5 s
  function s(x) { return (Math.round(x * 1000) / 1000) + 's'; }
  function paso(i) { return 'calc(' + s(S) + ' + var(--i)*' + s(0.32 * k) + ')'; }
  var placa = '0 3px 10px rgba(0,0,0,.35)';
  var tallado = '-.6px -.6px 0 rgba(0,0,0,.55),.6px .6px 0 rgba(255,255,255,.25)';
  var css =
    '#ll-firma{position:fixed;inset:0;z-index:2147483646;margin:0;padding:0;background:' + fondo + ';cursor:pointer;' +
    'transition:opacity ' + s(0.35 * k) + ' linear;-webkit-tap-highlight-color:transparent}' +
    '#ll-firma.ll-fuera{opacity:0;pointer-events:none}' +
    '#ll-firma .ic{position:absolute;left:50%;top:50%;width:120px;height:120px;margin:-60px 0 0 -60px;border-radius:50%}' +
    '#ll-firma .nm{position:absolute;left:0;right:0;bottom:40px;text-align:center;font:400 18px/1.3 Roboto,system-ui,sans-serif;color:' + (oscuro ? '#c9cedb' : '#767676') + '}' +
    '#ll-firma .pl{position:absolute;left:50%;top:50%;width:110px;height:46px;margin:' + (icono ? '84px' : '-23px') + ' 0 0 -55px;border-radius:6px;' +
    'display:flex;align-items:center;justify-content:center;box-shadow:' + placa + ';' +
    'background:radial-gradient(circle at 50% 45%,#8d8a84,#5f5c57 65%,#4a4844);' +
    'font:700 18px/1 LLRoboto,Roboto,"Segoe UI",system-ui,sans-serif;letter-spacing:.04em}' +
    '#ll-firma .qq{position:relative;display:inline-block}' +
    '#ll-firma .q{display:inline-block;color:#4a4844;text-shadow:' + tallado + ';clip-path:inset(0 0 100% 0);' +
    'animation-name:llrev,llenf;animation-duration:' + s(0.3 * k) + ',' + s(1.3 * k) + ';animation-timing-function:linear,ease-out;' +
    'animation-fill-mode:forwards,both;animation-delay:' + paso() + ',' + paso() + '}' +
    '#ll-firma .qq i{position:absolute;left:-1px;right:-1px;height:1.5px;top:6%;background:#7CFF7C;opacity:0;' +
    'box-shadow:0 0 3px 1px #39FF5A,0 0 7px 2px rgba(57,255,90,.6);animation:llhaz ' + s(0.3 * k) + ' linear forwards;animation-delay:' + paso() + '}' +
    '#ll-firma.quieto .q{clip-path:none;animation:none}#ll-firma.quieto .qq i{display:none}' +
    '@keyframes llrev{to{clip-path:inset(-6px -6px -6px -6px)}}' +
    '@keyframes llenf{0%,35%{color:#B9FFB0;text-shadow:0 0 4px #39FF5A,0 0 1px #fff}100%{color:#4a4844;text-shadow:' + tallado + '}}' +
    '@keyframes llhaz{0%{top:6%;opacity:1}95%{opacity:1}100%{top:92%;opacity:0}}';
  function el(tag, clase, padre) { var e = document.createElement(tag); if (clase) e.className = clase; if (padre) padre.appendChild(e); return e; }
  function montar() {
    var st = el('style', '', document.head || document.documentElement); st.textContent = css;
    var d = el('div', quieto ? 'quieto' : ''); d.id = 'll-firma'; d.setAttribute('aria-hidden', 'true');
    if (icono) { var img = el('img', 'ic', d); img.alt = ''; img.src = icono; }
    var pl = el('div', 'pl', d);
    'LuiLab'.split('').forEach(function (ch, i) {
      var qq = el('span', 'qq', pl); qq.style.setProperty('--i', i);
      el('span', 'q', qq).textContent = ch; el('i', '', qq);
    });
    if (cfg.nombre) el('div', 'nm', d).textContent = cfg.nombre;
    document.documentElement.appendChild(d);
    var listo = false;
    function salir() {
      if (listo) return; listo = true; d.classList.add('ll-fuera');
      setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); if (st.parentNode) st.parentNode.removeChild(st); }, 250);
    }
    d.addEventListener('click', salir);
    setTimeout(salir, quieto ? 900 : Math.round((S + 2.9 * k) * 1000));
  }
  if (document.body) montar(); else document.addEventListener('DOMContentLoaded', montar);
})();
