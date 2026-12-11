// Carga prendas de ejemplo con stock, para ver la tienda con datos: node frontend/pruebas/datos-demo.mjs
// Son datos inventados para desarrollar y demostrar. No hace falta correrlo para usar el sistema.
// Se puede repetir: una prenda que ya existe (por su nombre) no se vuelve a crear.
import { randomUUID } from 'node:crypto';

const GW = process.env.GATEWAY_URL ?? 'http://localhost:8080';
const EMAIL = process.env.ADMIN_EMAIL ?? 'admin@fav.example';
const CONTRASENA = process.env.ADMIN_PASSWORD ?? 'cambiar-admin-local';

async function http(metodo, ruta, { token, cuerpo, clave } = {}) {
  const r = await fetch(GW + ruta, {
    method: metodo,
    headers: {
      ...(cuerpo ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(clave ? { 'Idempotency-Key': clave } : {}),
    },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  const texto = await r.text();
  let datos; try { datos = JSON.parse(texto); } catch { datos = texto; }
  if (!r.ok) throw new Error(`${metodo} ${ruta}: ${r.status} ${texto}`);
  return datos;
}

const combinar = (talles, colores) => colores.flatMap((color) => talles.map((talle) => ({ talle, color })));
const LETRAS = 'LETRAS', NUMERICO = 'NUMERICO_PAR', UNICO = 'UNICO';

// agotadas: índices de variantes que quedan sin stock, para ver cómo se muestra.
const PRENDAS = [
  { nombre: 'Remera boxy', categoria: 'remeras', sistema: LETRAS, precio: 18900, descripcion: 'Algodón peinado, corte recto y escote redondo.', variantes: combinar(['S', 'M', 'L'], ['Blanco', 'Negro']) },
  { nombre: 'Remera oversize', categoria: 'remeras', sistema: LETRAS, precio: 21900, descripcion: 'Oversize, de jersey suave.', variantes: combinar(['S', 'M', 'L'], ['Lila']) },
  { nombre: 'Top halter', categoria: 'tops', sistema: LETRAS, precio: 15500, descripcion: 'Corto, de tiras finas.', variantes: combinar(['XS', 'S', 'M'], ['Naranja']) },
  { nombre: 'Top morley', categoria: 'tops', sistema: LETRAS, precio: 16900, descripcion: 'Morley ajustado con escote cuadrado.', variantes: combinar(['S', 'M'], ['Fucsia', 'Negro']) },
  { nombre: 'Body manga larga', categoria: 'bodys', sistema: LETRAS, precio: 22500, descripcion: 'Manga larga, con cierre a presión.', variantes: combinar(['S', 'M', 'L'], ['Bordo']) },
  { nombre: 'Buzo canguro', categoria: 'buzos', sistema: LETRAS, precio: 41900, descripcion: 'Frisa gruesa, con capucha y bolsillo canguro.', variantes: combinar(['S', 'M', 'L'], ['Gris', 'Azul']) },
  { nombre: 'Buzo de corderito', categoria: 'buzos', sistema: LETRAS, precio: 45900, descripcion: 'Corderito por dentro y por fuera.', variantes: combinar(['M', 'L'], ['Marrón', 'Crema']) },
  { nombre: 'Campera rompeviento', categoria: 'camperas', sistema: LETRAS, precio: 74900, descripcion: 'Rompeviento con cierre metálico.', variantes: combinar(['S', 'M', 'L'], ['Oliva']) },
  { nombre: 'Jean oxford', categoria: 'jeans', sistema: NUMERICO, precio: 58900, descripcion: 'Tiro alto y pierna recta, en denim rígido.', variantes: combinar(['36', '38', '40', '42'], ['Celeste']) },
  { nombre: 'Jean wide leg', categoria: 'jeans', sistema: NUMERICO, precio: 61900, descripcion: 'Wide leg, de tiro alto.', variantes: combinar(['38', '40', '42'], ['Negro']) },
  { nombre: 'Pantalón sastrero', categoria: 'pantalones', sistema: NUMERICO, precio: 49900, descripcion: 'Sastrero de pierna ancha, con pinzas.', variantes: combinar(['36', '38', '40'], ['Beige']) },
  { nombre: 'Pollera plisada', categoria: 'polleras', sistema: LETRAS, precio: 32900, descripcion: 'Midi plisada con cintura elástica.', variantes: combinar(['S', 'M', 'L'], ['Amarillo']) },
  { nombre: 'Short mom', categoria: 'shorts', sistema: NUMERICO, precio: 26900, descripcion: 'Denim gastado con ruedo desflecado.', variantes: combinar(['36', '38', '40'], ['Celeste']), agotadas: [0] },
  { nombre: 'Vestido slip', categoria: 'vestidos', sistema: LETRAS, precio: 64900, descripcion: 'Corto, de satén, con espalda descubierta.', variantes: combinar(['S', 'M', 'L'], ['Rojo']) },
  { nombre: 'Vestido de lino', categoria: 'vestidos', sistema: LETRAS, precio: 59900, descripcion: 'Largo, de lino, con tajo lateral.', variantes: combinar(['S', 'M'], ['Verde', 'Crema']) },
  { nombre: 'Conjunto de hilo', categoria: 'conjuntos', sistema: LETRAS, precio: 68900, descripcion: 'Top y pantalón de hilo.', variantes: combinar(['S', 'M'], ['Violeta', 'Rosa']) },
  { nombre: 'Abanico de madera', categoria: 'abanicos', sistema: UNICO, precio: 9900, descripcion: 'De madera y tela estampada.', variantes: combinar(['U'], ['Rojo', 'Amarillo', 'Verde']) },
  { nombre: 'Riñonera de ecocuero', categoria: 'accesorios', sistema: UNICO, precio: 23900, descripcion: 'Ecocuero con correa regulable.', variantes: combinar(['U'], ['Negro', 'Marrón']), agotadas: [0, 1] },
];
// Una promoción alcanza categorías, o prendas puntuales por su nombre.
const PROMOCIONES = [
  { nombre: 'Semana de remeras', porcentaje: 20, categorias: ['remeras'] },
  { nombre: 'Verano en vestidos', porcentaje: 15, categorias: ['vestidos'] },
  { nombre: 'Destacados de la semana', porcentaje: 30, prendas: ['Buzo canguro', 'Jean oxford', 'Top morley'] },
];

const { token } = await http('POST', '/usuarios/v1/sesiones', { cuerpo: { email: EMAIL, contrasena: CONTRASENA } });

const ids = {};
for (const prenda of PRENDAS) {
  const { items } = await http('GET', `/catalogo/v1/admin/productos?categoria=${prenda.categoria}&tamano=100`, { token });
  const existente = items.find((p) => p.nombre === prenda.nombre);
  if (existente) {
    ids[prenda.nombre] = existente.productoId;
    console.log(`Ya estaba: ${prenda.nombre}`);
    continue;
  }
  const creado = await http('POST', '/catalogo/v1/admin/productos', { token, cuerpo: {
    nombre: prenda.nombre, descripcion: prenda.descripcion, categoria: prenda.categoria, sistemaTalles: prenda.sistema,
    precioBase: { monto: prenda.precio, moneda: 'ARS' }, variantes: prenda.variantes,
  } });
  ids[prenda.nombre] = creado.productoId;
  for (const [i, v] of creado.variantes.entries()) {
    if (prenda.agotadas?.includes(i)) continue;
    await http('POST', '/inventario/v1/ingresos', { token, clave: randomUUID(), cuerpo: { varianteId: v.varianteId, canal: 'ONLINE', cantidad: 5 } });
  }
  await http('POST', `/catalogo/v1/admin/productos/${creado.productoId}/publicar`, { token });
  console.log(`Creada: ${prenda.nombre}`);
}

const existentes = (await http('GET', '/catalogo/v1/promociones', { token })).items;
const desde = new Date(Date.now() - 36e5).toISOString(), hasta = new Date(Date.now() + 30 * 864e5).toISOString();
for (const p of PROMOCIONES) {
  if (existentes.some((e) => e.nombre === p.nombre)) continue;
  const alcance = p.categorias
    ? { tipo: 'CATEGORIA', ids: p.categorias }
    : { tipo: 'PRODUCTO', ids: p.prendas.map((nombre) => ids[nombre]) };
  await http('POST', '/catalogo/v1/promociones', { token, cuerpo: {
    nombre: p.nombre, porcentaje: p.porcentaje, alcance, tipo: 'PORCENTAJE', vigencia: { desde, hasta },
  } });
  console.log(`Promoción: ${p.nombre}`);
}
console.log('Listo.');
