import { describe, expect, it } from 'vitest';
import { opcionesDe, ordenarProductos, sinStockPara, textoStock } from './elegirVariante.js';

const jean = [
  { varianteId: 'var-jean-38', color: 'Celeste', talle: '38' },
  { varianteId: 'var-jean-36', color: 'Celeste', talle: '36' },
];

describe('elegir una variante en el panel', () => {
  it('muestra primero las prendas publicadas, por nombre', () => {
    const r = ordenarProductos([
      { nombre: 'Jean wide leg', publicado: true }, { nombre: 'Jean azul', publicado: false }, { nombre: 'Jean mom', publicado: true },
    ]);
    expect(r.map((p) => p.nombre)).toEqual(['Jean mom', 'Jean wide leg', 'Jean azul']);
  });

  it('cada variante lleva su stock físico; la que Inventario no conoce tiene 0', () => {
    const r = opcionesDe(jean, [{ varianteId: 'var-jean-38', online: 5, fisico: 2, reservado: 0, disponibleOnline: 5 }]);
    expect(Object.fromEntries(r.map((o) => [o.varianteId, o.fisico]))).toEqual({ 'var-jean-38': 2, 'var-jean-36': 0 });
  });

  it('si Inventario no respondió no afirma que no hay stock, y se puede elegir', () => {
    for (const stocks of [undefined, null]) {
      const [opcion] = opcionesDe(jean, stocks);
      expect(opcion.fisico).toBeUndefined();
      expect(textoStock(opcion.fisico)).toBe('');
      expect(sinStockPara(opcion, true)).toBe(false);
    }
  });

  it('sin stock no se puede mandar al gimnasio, pero sí vender en el local (HU-17.6)', () => {
    for (const fisico of [0, -1]) {
      expect(sinStockPara({ fisico }, true)).toBe(true);
      expect(sinStockPara({ fisico }, false)).toBe(false);
    }
    expect(sinStockPara({ fisico: 1 }, true)).toBe(false);
  });

  it('dice cuántas hay en el local', () => {
    expect(textoStock(4)).toBe('4 en el local');
    expect(textoStock(0)).toBe('sin stock');
    expect(textoStock(-2)).toBe('-2 en el local');
  });
});
