import { Dibujo } from './FotoPrenda.jsx';
import { ILUSTRACIONES } from './ilustraciones.js';

const PRENDAS = [
  { capas: ILUSTRACIONES.conjuntos[0], color: 'violeta', x: 72, y: 62, ancho: 168 },
  { capas: ILUSTRACIONES.jeans[0], color: 'celeste', x: 236, y: 34, ancho: 188 },
  { capas: ILUSTRACIONES.vestidos[0], color: 'crema', x: 420, y: 22, ancho: 178 },
];

// Banner del inicio: tres prendas de ejemplo en órbita. El anillo va en dos mitades, la trasera detrás del planeta y de
// las prendas y la delantera por encima; la luna lo recorre y cambia de mitad (ver estilos.css).
export default function Portada() {
  return (
    <section className="portada">
      <div className="portada-interior">
        <div className="portada-texto">
          <h1>Ropa con órbita propia.</h1>
          <p>Tu talle, tu color, tu estilo. Comprá online, con cuenta o sin ella.</p>
        </div>
        <svg className="portada-orbita" viewBox="0 0 660 270" aria-hidden="true">
          <circle className="orbita-planeta" cx="330" cy="140" r="128" />
          <path className="orbita-anillo" d="M 28 182.4 A 305 70 -8 0 1 632 97.6" />
          <circle className="orbita-luna orbita-luna-detras" cx="28" cy="182.4" r="8" />
          {PRENDAS.map(({ capas, color, x, y, ancho }) => (
            <Dibujo key={color} capas={capas} color={color} x={x} y={y} width={ancho} height={ancho * 1.05} />
          ))}
          <path className="orbita-anillo" d="M 632 97.6 A 305 70 -8 0 1 28 182.4" />
          <circle className="orbita-luna orbita-luna-delante" cx="28" cy="182.4" r="8" />
        </svg>
      </div>
    </section>
  );
}
