import { useLayoutEffect, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router';
import SugerenciaEmail from '../componentes/SugerenciaEmail.jsx';
import { sugerirEmail } from '../email.js';
import { useSesion } from '../sesion/contexto.jsx';
import { rutaDeVuelta } from '../sesion/sesion.js';

const LARGO_MINIMO = 8; // RN-26

const TEXTOS = {
  ingresar: { titulo: 'Hola de nuevo', bajada: 'Ingresá para ver tus compras.', boton: 'Ingresar', ocupado: 'Ingresando…' },
  registrar: { titulo: 'Creá tu cuenta', bajada: 'Seguí tus pedidos desde un solo lugar.', boton: 'Crear cuenta', ocupado: 'Creando tu cuenta…' },
};

function mensajeDeError(error) {
  switch (error.codigo) {
    case 'CREDENCIALES_INVALIDAS': return 'El email o la contraseña no son correctos.'; // no revela si el email existe (HU-18.3)
    case 'EMAIL_EN_USO': return 'Ya hay una cuenta con ese email. Probá ingresar.';
    default:
  }
  if (error.estado === 429) return 'Hubo demasiados intentos. Esperá un minuto y probá de nuevo.';
  return 'No pudimos procesar el pedido en este momento. Probá de nuevo en un rato.';
}

export default function Acceso({ modo }) {
  const { sesion, ingresar, registrar } = useSesion();
  const navegar = useNavigate();
  const [parametros] = useSearchParams();
  const { state, search } = useLocation();
  const volver = state?.fondo ?? rutaDeVuelta(parametros.get('volver'));
  const dialogo = useRef(null);
  const campoEmail = useRef(null);

  useLayoutEffect(() => {
    const ventana = dialogo.current;
    if (!ventana) return;
    ventana.showModal();
    campoEmail.current.focus();
    return () => ventana.close();
  }, []);

  const [email, setEmail] = useState('');
  const [emailSugerido, setEmailSugerido] = useState(null);
  const [contrasena, setContrasena] = useState('');
  const [verContrasena, setVerContrasena] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [errorCampo, setErrorCampo] = useState({});

  if (sesion && !enviando) return <Navigate to={volver} replace />;

  const textos = TEXTOS[modo];
  const esRegistro = modo === 'registrar';

  const cerrar = () => {
    if (enviando) return;
    if (state?.fondo) navegar(-1);
    else navegar('/', { replace: true });
  };

  const cambiarModo = () => {
    setContrasena('');
    setVerContrasena(false);
    setEmailSugerido(null);
    setError('');
    setErrorCampo({});
    campoEmail.current.focus();
    navegar((esRegistro ? '/ingresar' : '/registrarme') + search, { replace: true, state });
  };

  const enviar = async (e) => {
    e.preventDefault();
    setError('');
    setErrorCampo({});
    if (esRegistro && contrasena.length < LARGO_MINIMO) {
      setErrorCampo({ contrasena: `Tiene que tener al menos ${LARGO_MINIMO} caracteres.` });
      return;
    }
    setEnviando(true);
    try {
      await (esRegistro ? registrar : ingresar)(email.trim(), contrasena);
      // El navegador puede haber cerrado el diálogo con Atrás durante el envío.
      if (!dialogo.current) return;
      if (state?.fondo) navegar(-1);
      else navegar(volver, { replace: true });
    } catch (falla) {
      const campos = Object.fromEntries((falla.errores ?? []).map((c) => [c.campo, c.mensaje]));
      setErrorCampo(campos);
      if (Object.keys(campos).length === 0) setError(mensajeDeError(falla));
      setEnviando(false);
    }
  };

  return (
    <dialog ref={dialogo} className="acceso" aria-labelledby="acceso-titulo"
      onCancel={(e) => { e.preventDefault(); cerrar(); }}
      onClick={(e) => { if (e.target === e.currentTarget) cerrar(); }}>
      <form className="acceso-formulario" onSubmit={enviar} noValidate>
        <button type="button" className="acceso-cerrar" aria-label="Cerrar" onClick={cerrar} disabled={enviando}>×</button>
        <div className="acceso-marca">
          <img src="/logo.svg" alt="" />
          <span><strong>FAV</strong>del universo</span>
        </div>
        <h2 id="acceso-titulo">{textos.titulo}</h2>
        <p className="acceso-bajada">{textos.bajada}</p>

        {error && <p className="acceso-error" role="alert">{error}</p>}

        <label className="acceso-campo">
          <span>Email</span>
          <input ref={campoEmail} type="email" name="email" autoComplete="email" required value={email}
            aria-invalid={Boolean(errorCampo.email)}
            onChange={(e) => { setEmail(e.target.value); setEmailSugerido(null); }}
            onBlur={() => esRegistro && setEmailSugerido(sugerirEmail(email))} />
          {errorCampo.email && <small role="alert">{errorCampo.email}</small>}
          {esRegistro && emailSugerido && (
            <SugerenciaEmail sugerido={emailSugerido} alUsar={(corregido) => { setEmail(corregido); setEmailSugerido(null); setErrorCampo({}); }} />
          )}
        </label>

        <label className="acceso-campo">
          <span>Contraseña</span>
          <div className="acceso-contrasena">
            <input type={verContrasena ? 'text' : 'password'} name="contrasena" required value={contrasena}
              autoComplete={esRegistro ? 'new-password' : 'current-password'} aria-invalid={Boolean(errorCampo.contrasena)}
              onChange={(e) => setContrasena(e.target.value)} />
            <button type="button" className="boton-texto" aria-pressed={verContrasena} onClick={() => setVerContrasena((v) => !v)}>
              {verContrasena ? 'Ocultar' : 'Mostrar'}
            </button>
          </div>
          {errorCampo.contrasena
            ? <small role="alert">{errorCampo.contrasena}</small>
            : esRegistro && <small className="acceso-ayuda">Al menos {LARGO_MINIMO} caracteres.</small>}
        </label>

        <button type="submit" className="boton boton-ancho" disabled={enviando || !email.trim() || !contrasena}>
          {enviando ? textos.ocupado : textos.boton}
        </button>

        <p className="acceso-cambiar">
          {esRegistro ? '¿Ya tenés cuenta?' : '¿Primera vez en FAV?'}{' '}
          <button type="button" className="boton-texto" disabled={enviando} onClick={cambiarModo}>
            {esRegistro ? 'Ingresá' : 'Creá tu cuenta'}
          </button>
        </p>
      </form>
    </dialog>
  );
}
