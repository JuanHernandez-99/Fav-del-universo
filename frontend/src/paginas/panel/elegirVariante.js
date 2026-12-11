// Lógica para elegir una variante en el panel (venta del local y reposición al gimnasio), sin React.
import { filasDeStock } from './stock.js';

// Las prendas de una categoría: primero las publicadas y, dentro de cada grupo, por nombre. Las no publicadas también se
// pueden elegir: la mercadería nueva suele estar primero en el local (SPEC §3).
export const ordenarProductos = (productos) =>
  [...productos].sort((a, b) => Number(b.publicado) - Number(a.publicado) || a.nombre.localeCompare(b.nombre, 'es'));

// Las variantes de una prenda con su stock en el local. stocks: lo que respondió Inventario; undefined si se está
// consultando y null si no respondió: en esos casos no se sabe cuántas hay, y no se afirma que no quedan.
export function opcionesDe(variantes, stocks) {
  return filasDeStock(variantes, stocks ?? []).map(({ varianteId, color, talle, fisico }) => ({
    varianteId, color, talle, fisico: stocks ? fisico : undefined,
  }));
}

// La venta del local nunca se bloquea por stock (HU-17.6). Una reposición sin stock físico la rechaza Inventario.
export const sinStockPara = (opcion, exigeStock) => exigeStock && opcion.fisico !== undefined && opcion.fisico <= 0;

export function textoStock(fisico) {
  if (fisico === undefined) return '';
  return fisico === 0 ? 'sin stock' : `${fisico} en el local`;
}
