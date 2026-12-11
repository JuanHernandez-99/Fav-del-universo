// "+" y "−" de los botones de cantidad, con el mismo trazo que el resto de los íconos.
export default function Signo({ mas = false }) {
  return <svg className="signo" viewBox="0 0 12 12" aria-hidden="true"><path d={mas ? 'M2 6h8M6 2v8' : 'M2 6h8'} /></svg>;
}
