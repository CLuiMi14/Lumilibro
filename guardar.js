/* Guardar respaldo donde TÚ elijas (mismo archivo en todas las apps de LuiLab).
   - Computador (Chrome/Edge): abre el explorador para elegir carpeta (puede ser Drive) y recuerda la última.
   - Celular: abre el menú "Compartir" (Drive, Archivos, correo...). En Drive eliges la carpeta.
   - Si nada de eso existe o falla: descarga normal.
   Devuelve: 'carpeta' | 'compartido' | 'descarga' | 'cancelado'. Solo 'cancelado' significa que NO se guardó. */
(function (root) {
  'use strict';

  function esCancelacion(e) { return !!e && (e.name === 'AbortError'); }

  function descargar(blob, nombre, env) {
    var d = env.document, url = env.URL.createObjectURL(blob), a = d.createElement('a');
    a.href = url; a.download = nombre; (d.body || d.documentElement).appendChild(a); a.click();
    if (a.remove) a.remove();
    env.setTimeout(function () { try { env.URL.revokeObjectURL(url); } catch (e) {} }, 5000);
    return 'descarga';
  }

  function porCarpeta(blob, nombre, env) {
    return env.showSaveFilePicker({
      suggestedName: nombre,
      id: 'respaldos-luilab',
      startIn: 'documents',
      types: [{ description: 'Respaldo (JSON)', accept: { 'application/json': ['.json'] } }]
    }).then(function (h) {
      return h.createWritable().then(function (w) {
        return w.write(blob).then(function () { return w.close(); });
      });
    }).then(function () { return 'carpeta'; });
  }

  /* Android solo deja compartir ciertos tipos. Se prueba, en orden: .json como application/json,
     .json como texto y, por último, .txt (el contenido es el mismo y se restaura igual). */
  function porMenu(blob, nombre, titulo, env) {
    var nav = env.navigator, base = nombre.replace(/\.json$/i, '');
    var cand = [
      [blob.type || 'application/json', nombre],
      ['text/plain', nombre],
      ['text/plain', base + '.txt']
    ], i, f;
    for (i = 0; i < cand.length; i++) {
      f = new env.File([blob], cand[i][1], { type: cand[i][0] });
      if (nav.canShare({ files: [f] })) {
        return nav.share({ files: [f], title: titulo || nombre }).then(function () { return 'compartido'; });
      }
    }
    return null;
  }

  function guardar(blob, nombre, opts, envIn) {
    opts = opts || {};
    var env = envIn || root, nav = env.navigator || {};
    var esJson = /\.json$/i.test(nombre);
    var chain = Promise.resolve(null);
    if (!esJson) { /* solo los respaldos .json piden carpeta; lo demás se descarga como siempre */ }
    else if (typeof env.showSaveFilePicker === 'function') {
      chain = porCarpeta(blob, nombre, env).catch(function (e) {
        if (esCancelacion(e)) return 'cancelado';
        return null; /* sin permiso o sin gesto: se prueba lo siguiente */
      });
    } else if (typeof nav.share === 'function' && typeof nav.canShare === 'function' && typeof env.File === 'function') {
      chain = Promise.resolve().then(function () { return porMenu(blob, nombre, opts.titulo, env); }).catch(function (e) {
        if (esCancelacion(e)) return 'cancelado';
        return null;
      });
    }
    return chain.then(function (r) { return r || descargar(blob, nombre, env); });
  }

  function mensaje(r) {
    if (r === 'carpeta') return 'Respaldo guardado en la carpeta que elegiste ✅';
    if (r === 'compartido') return 'Respaldo enviado. Si elegiste Drive, ya está en tu carpeta ✅';
    if (r === 'descarga') return 'Respaldo descargado (está en Descargas). Muévelo a tu carpeta de respaldos.';
    return 'No se guardó el respaldo (cancelaste).';
  }

  var API = { guardar: guardar, mensaje: mensaje, _descargar: descargar };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.CLGuardar = API;
})(typeof window !== 'undefined' ? window : globalThis);
