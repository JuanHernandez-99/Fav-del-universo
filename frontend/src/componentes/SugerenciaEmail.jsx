// Aviso de email mal tipeado. No bloquea: quien tenga ese dominio de verdad puede seguir.
export default function SugerenciaEmail({ sugerido, alUsar }) {
  return (
    <small className="acceso-ayuda" role="status">
      ¿Quisiste decir <button type="button" className="boton-texto sugerencia-email" onClick={() => alUsar(sugerido)}>{sugerido}</button>?
    </small>
  );
}
