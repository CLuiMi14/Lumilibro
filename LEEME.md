# Lumilibro

Lector de **PDF, Word (.docx) y EPUB** con perfiles de luz (Día, Cálido, Sepia, Noche), 1 o 2 páginas con giro animado, subrayado, notas, lápiz, marcadores, citas, búsqueda, índice, lectura en voz alta con palabra resaltada, modo enfoque y pausas 20-20-20.

Todo funciona **sin conexión** y los datos quedan **solo en tu equipo** (IndexedDB). No hay nube ni cuentas.

## Publicar en GitHub Pages
1. Repositorio público: Settings > General > Change visibility > Public.
2. Settings > Pages > Source: `main` / `root`.
3. Abre `https://cluimi14.github.io/Lumilibro/` en Chrome o Edge e instálala ("Instalar app").

## Notas de diseño
- Sin build: HTML, CSS y JS estáticos (módulos ES). Librerías en `lib/` (PDF.js, mammoth, JSZip; licencias incluidas).
- Cada vez que cambies archivos, sube `VERSION` en `sw.js`.
- PDF: se ve idéntico al original. Word y EPUB se reacomodan en páginas; los números de página dependen del tamaño de pantalla y de la letra.
- Los subrayados y notas de Word/EPUB se anclan al texto (sobreviven a cambios de tamaño). Los trazos de lápiz en Word/EPUB quedan ligados al tamaño actual de pantalla y letra.
- No soporta: PDF con clave, PDF escaneados (sin texto) para voz/búsqueda, .doc antiguo.
- "Abrir con Lumilibro" desde el sistema (PC) y "Compartir" (Android) están declarados en el manifiesto; depende del navegador y sistema.

## Novedades v1.1
- Respaldo completo (biblioteca + marcas + ajustes, sin los archivos) y aviso semanal; restaurar suma sin borrar.
- PIN opcional (bloquea la pantalla; no cifra los datos). Botón "i" con ayuda, respaldo y PIN.
- `sw.js` solo borra cachés `lumilibro-*` (ya no toca los de otras apps del mismo origen).
- Importar marcas valida y limpia el contenido; CSP en index.html; PDF.js sin `eval`.
- Botones cuadrados semiredondeados e ícono nuevo (medallón L verde).
