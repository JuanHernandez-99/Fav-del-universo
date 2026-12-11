import { useEffect, useState } from 'react';
import { colorDeMuestra, nombreCategoria } from '../dominio.js';
import { esTonoOscuro, ilustracionDe } from './ilustraciones.js';

// Las capas de una ilustración, pintadas del color de la variante.
export function Dibujo({ capas, color, ...resto }) {
  const tono = colorDeMuestra(color);
  return (
    <svg viewBox="0 0 200 210" aria-hidden="true" {...resto} className={`dibujo${esTonoOscuro(tono) ? ' oscuro' : ''}`}>
      {capas.map(([tipo, d], i) => <path key={i} className={tipo} d={d} fill={tipo === 'base' ? tono : undefined} />)}
    </svg>
  );
}

// Se muestra mientras una prenda no tenga foto, o si la foto no carga: una ilustración del color elegido.
// El nombre de la prenda, o si no dice nada su id (semilla), elige cuál de las ilustraciones de la categoría.
function Silueta({ categoria, color, semilla, prenda }) {
  return (
    <div className="silueta" role="img" aria-label={`${nombreCategoria(categoria)}${color ? ` color ${color}` : ''}, sin foto`}>
      <Dibujo capas={ilustracionDe(categoria, semilla, prenda)} color={color} />
    </div>
  );
}

// nombre es el texto alternativo (vacío si la imagen es decorativa); prenda, el nombre del producto.
export default function FotoPrenda({ foto, categoria, color, nombre, prenda, semilla, prioridad = false }) {
  const [fallo, setFallo] = useState(false);
  useEffect(() => setFallo(false), [foto]);

  if (!foto || fallo) return <Silueta categoria={categoria} color={color} semilla={semilla} prenda={prenda} />;
  return (
    <img src={foto} alt={nombre} loading={prioridad ? 'eager' : 'lazy'} onError={() => setFallo(true)} />
  );
}
