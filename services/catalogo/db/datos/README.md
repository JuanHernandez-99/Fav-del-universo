# Datos de ejemplo del catálogo

Son **semillas**: `catalogo-init` las carga en MongoDB solo si la base está vacía. Después, la base vive en el volumen `mongo-catalogo-data`, y lo que se carga desde el panel queda ahí, no en estos archivos ([DISENO §8](../../DISENO.md)).

| Archivo | Qué es | ¿Lo usa FAV? |
|---|---|---|
| `categorias.json` | Las 13 categorías | Sí, siempre |
| `productos_minimo.json` | Los 2 productos del contrato, con variantes que tienen stock en Inventario | Sí: es la carga por defecto (`CATALOGO_CARGA=minimo`) |
| `productos.json` | Catálogo genérico del TP: 250 productos | **No.** Solo con `CATALOGO_CARGA=completa`, para `../consultas.js` y pruebas de carga. Sus variantes no existen en Inventario: no se pueden comprar |
| `promociones.json` | Promociones con fechas fijas de nov./dic. 2026 | **No.** Solo con `CATALOGO_CARGA=completa` |
| `generar.py` | Genera los cuatro JSON (semilla fija) | Se corre a mano |

Los JSON no admiten comentarios (`mongoimport` los lee tal cual): por eso la aclaración está acá.
