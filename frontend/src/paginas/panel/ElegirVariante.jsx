import { useEffect, useState } from 'react';
import { buscarProductosAdmin, consultarStockAdmin, listarProductosAdmin } from '../../api.js';
import { CATEGORIAS, nombreCategoria } from '../../dominio.js';
import { opcionesDe, ordenarProductos, sinStockPara, textoStock } from './elegirVariante.js';

const ESPERA_BUSQUEDA = 300;
const MAXIMO_CATEGORIA = 100; // el máximo por página que acepta Catálogo

const talleLegible = (t) => (t === 'U' ? 'Único' : t);

// Las variantes de una prenda. El stock se pide al abrirla: si Inventario no responde, se puede elegir igual.
function Variantes({ token, producto, exigeStock, elegidas, version, alElegir, alFallar }) {
  const [stocks, setStocks] = useState(undefined);

  useEffect(() => {
    const control = new AbortController();
    consultarStockAdmin(token, producto.variantes.map((v) => v.varianteId), { signal: control.signal })
      .then(({ items }) => setStocks(items))
      .catch((e) => { if (!control.signal.aborted) { setStocks(null); alFallar(e); } });
    return () => control.abort();
  }, [token, producto, version, alFallar]);

  return (
    <>
      <div className="elegir-variantes">
        {opcionesDe(producto.variantes, stocks).map((o) => {
          const cantidad = elegidas[o.varianteId];
          return (
            <button key={o.varianteId} type="button" disabled={sinStockPara(o, exigeStock)} aria-pressed={Boolean(cantidad)} onClick={() => alElegir(producto, o)}>
              <span>{o.color} · {talleLegible(o.talle)}</span>
              <small>{[textoStock(o.fisico), cantidad > 0 && !exigeStock && `${cantidad} en la venta`].filter(Boolean).join(' · ') || (stocks === undefined ? '…' : 'stock sin datos')}</small>
            </button>
          );
        })}
      </div>
      {stocks === null && <p className="local-fisico">No pudimos consultar el stock del local.</p>}
    </>
  );
}

// Elegir una variante buscando por nombre o recorriendo categoría → prenda → variante.
// elegidas: { varianteId: cantidad }, para marcarlas. exigeStock: no deja elegir una variante sin stock físico.
// version: al cambiar, se vuelve a pedir el stock.
export default function ElegirVariante({ token, alElegir, alFallar, elegidas = {}, exigeStock = false, version = 0 }) {
  const [texto, setTexto] = useState('');
  const [porCategoria, setPorCategoria] = useState(false);
  const [categoria, setCategoria] = useState('');
  const [lista, setLista] = useState(null); // { productos, total }
  const [error, setError] = useState(false);
  const [abierto, setAbierto] = useState('');
  const [reintento, setReintento] = useState(0);

  const q = texto.trim();
  const buscando = q.length >= 2;

  useEffect(() => {
    setLista(null);
    setError(false);
    setAbierto('');
    if (!buscando && !categoria) return undefined;
    const control = new AbortController();
    const opciones = { signal: control.signal };
    const pedir = () => (buscando ? buscarProductosAdmin(token, q, opciones) : listarProductosAdmin(token, { categoria, orden: 'nombre', tamano: MAXIMO_CATEGORIA }, opciones))
      .then(({ items, total }) => {
        setLista({ productos: buscando ? items : ordenarProductos(items), total });
        if (items.length === 1) setAbierto(items[0].productoId);
      })
      .catch((e) => { if (!control.signal.aborted) { setError(true); alFallar(e); } });
    const temporizador = setTimeout(pedir, buscando ? ESPERA_BUSQUEDA : 0);
    return () => { clearTimeout(temporizador); control.abort(); };
  }, [q, buscando, categoria, token, alFallar, reintento]);

  // Se usa una forma por vez: escribir cierra las categorías, y abrirlas borra el texto.
  const escribir = (valor) => { setTexto(valor); if (valor.trim()) { setPorCategoria(false); setCategoria(''); } };
  const alternarCategorias = () => { setPorCategoria((v) => !v); setCategoria(''); setTexto(''); };

  const resultados = (
    <>
      {error && <p className="aviso" role="alert">No pudimos cargar las prendas. <button type="button" className="boton-texto" onClick={() => setReintento((n) => n + 1)}>Reintentar</button></p>}
      {(buscando || categoria) && !lista && !error && <p className="elegir-estado" role="status">Cargando prendas…</p>}
      {lista?.productos.length === 0 && <p className="elegir-estado" role="status">{buscando ? 'No hay prendas con ese texto.' : 'No hay prendas en esta categoría.'}</p>}
      {lista?.productos.length > 0 && (
        <ul className="elegir-productos">
          {lista.productos.map((p) => {
            const estaAbierto = abierto === p.productoId;
            return (
              <li key={p.productoId}>
                <button type="button" className="elegir-producto" aria-expanded={estaAbierto} onClick={() => setAbierto(estaAbierto ? '' : p.productoId)}>
                  <svg className="elegir-flecha" viewBox="0 0 12 12" aria-hidden="true"><polyline points="4.5,3 7.5,6 4.5,9" /></svg>
                  <span>{p.nombre}</span>
                  {buscando && <small>{nombreCategoria(p.categoria)}</small>}
                  {!p.publicado && <span className="resultado-estado neutro">No publicado</span>}
                </button>
                {estaAbierto && <Variantes token={token} producto={p} exigeStock={exigeStock} elegidas={elegidas} version={version} alElegir={alElegir} alFallar={alFallar} />}
              </li>
            );
          })}
        </ul>
      )}
      {lista && lista.total > lista.productos.length && <p className="elegir-estado">Se ven {lista.productos.length} de {lista.total} prendas. {buscando ? 'Escribí un poco más para encontrar la que buscás.' : 'Si no está, buscala por nombre.'}</p>}
    </>
  );

  return (
    <section className="local-buscador" aria-label="Elegir una prenda">
      <label className="acceso-campo">
        <span>Buscar la prenda</span>
        <input type="search" value={texto} onChange={(e) => escribir(e.target.value)} placeholder="Nombre o descripción, por ejemplo “jean”" />
      </label>
      {buscando && resultados}

      <button type="button" className="elegir-desplegar" aria-expanded={porCategoria} aria-controls="elegir-categorias" onClick={alternarCategorias}>
        <svg className="elegir-flecha" viewBox="0 0 12 12" aria-hidden="true"><polyline points="4.5,3 7.5,6 4.5,9" /></svg>
        Elegir por categoría
      </button>
      {porCategoria && (
        <div id="elegir-categorias">
          <div className="panel-filtros elegir-categorias" role="group" aria-label="Categorías">
            {CATEGORIAS.map(([id, nombre]) => (
              <button key={id} type="button" aria-pressed={categoria === id} onClick={() => setCategoria(id)}>{nombre}</button>
            ))}
          </div>
          {resultados}
        </div>
      )}
    </section>
  );
}
