/* Configuración de mantenimiento de esta app: solo lo que coincide aquí se puede borrar. */
(function (r) {
  var C = {
    "label": "Lumilibro",
    "cache": "lumilibro-",
    "prefixes": [
      "lumilibro:"
    ],
    "keys": [],
    "idb": [
      "lumilibro"
    ],
    "aviso": "Los archivos que abriste no van en el respaldo: tendrás que abrirlos de nuevo."
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = C;
  else { r.CL_MANT = C; if (r.CLMant) r.CLMant.auto(C); }
})(typeof window !== 'undefined' ? window : globalThis);
