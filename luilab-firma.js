/* LuiLab · firma animada A4 (láser verde en piedra). Común a todas las apps.
   Se muestra una vez al abrir la app (no al volver de segundo plano ni al recargar en la misma sesión).
   Tocar la pantalla la salta. Con "reducir movimiento" se muestra quieta y breve. Solo CSS: sin consumo extra. */
(function () {
  'use strict';
  var CLAVE = 'll_firma_vista';
  try { if (sessionStorage.getItem(CLAVE)) return; sessionStorage.setItem(CLAVE, '1'); } catch (e) { }
  var quieto = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var css =
    '#ll-firma{position:fixed;inset:0;z-index:2147483646;display:flex;align-items:center;justify-content:center;' +
    'background:rgba(20,20,18,.55);transition:opacity .35s ease;cursor:pointer;' +
    '-webkit-tap-highlight-color:transparent}' +
    '#ll-firma.ll-fuera{opacity:0;pointer-events:none}' +
    '#ll-firma .pl{width:min(86vw,520px);aspect-ratio:2.4/1;border-radius:18px;display:flex;align-items:center;justify-content:center;' +
    'background:radial-gradient(circle at 50% 45%,#8d8a84,#5f5c57 65%,#4a4844);box-shadow:0 10px 30px rgba(0,0,0,.45),inset 0 1px 0 rgba(255,255,255,.18)}' +
    '#ll-firma .w{display:flex;align-items:center;justify-content:center;line-height:1;' +
    'font:700 clamp(40px,13vw,92px)/1 LLRoboto,Roboto,"Segoe UI",system-ui,sans-serif;letter-spacing:.04em;' +
    'padding-left:.04em;transform:translateY(.02em)}' +
    '#ll-firma .qq{position:relative;display:inline-block}' +
    '#ll-firma .q{display:inline-block;color:#4a4844;text-shadow:-1px -1px 0 rgba(0,0,0,.55),1px 1px 0 rgba(255,255,255,.25);' +
    'clip-path:inset(0 0 100% 0);animation-name:llrev,llenf;animation-duration:.3s,1.3s;' +
    'animation-timing-function:linear,ease-out;animation-fill-mode:forwards,both;' +
    'animation-delay:calc(var(--i)*.32s),calc(var(--i)*.32s)}' +
    '#ll-firma .qq i{position:absolute;left:-3px;right:-3px;height:3px;top:6%;background:#7CFF7C;border-radius:2px;' +
    'box-shadow:0 0 6px 2px #39FF5A,0 0 14px 4px rgba(57,255,90,.6);opacity:0;animation:llhaz .3s linear forwards;' +
    'animation-delay:calc(var(--i)*.32s)}' +
    '#ll-firma.quieto .q{clip-path:none;animation:none}#ll-firma.quieto .qq i{display:none}' +
    '@keyframes llrev{to{clip-path:inset(-10px -10px -10px -10px)}}' +
    '@keyframes llenf{0%,35%{color:#B9FFB0;text-shadow:0 0 8px #39FF5A,0 0 2px #fff}' +
    '100%{color:#4a4844;text-shadow:-1px -1px 0 rgba(0,0,0,.55),1px 1px 0 rgba(255,255,255,.25)}}' +
    '@keyframes llhaz{0%{top:6%;opacity:1}95%{opacity:1}100%{top:92%;opacity:0}}';
  var DURA = quieto ? 900 : 2900; // 6 letras: 5×0,32 s + 1,3 s de enfriado
  function montar() {
    var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    var d = document.createElement('div'); d.id = 'll-firma'; d.setAttribute('aria-hidden', 'true');
    if (quieto) d.className = 'quieto';
    var w = document.createElement('div'); w.className = 'w';
    'LuiLab'.split('').forEach(function (ch, i) {
      var qq = document.createElement('span'); qq.className = 'qq'; qq.style.setProperty('--i', i);
      var q = document.createElement('span'); q.className = 'q'; q.textContent = ch;
      qq.appendChild(q); qq.appendChild(document.createElement('i')); w.appendChild(qq);
    });
    var pl = document.createElement('div'); pl.className = 'pl'; pl.appendChild(w); d.appendChild(pl); document.body.appendChild(d);
    var listo = false;
    function salir() {
      if (listo) return; listo = true; d.classList.add('ll-fuera');
      setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); if (st.parentNode) st.parentNode.removeChild(st); }, 400);
    }
    d.addEventListener('click', salir); d.addEventListener('touchstart', salir, { passive: true });
    setTimeout(salir, DURA);
  }
  if (document.body) montar(); else document.addEventListener('DOMContentLoaded', montar);
})();
