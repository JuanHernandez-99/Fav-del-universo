# ADR-016 · Validación del token en el gateway

| | |
|---|---|
| **Estado** | Aceptada · 04/11/2026 |
| **Fecha** | 04/11/2026 |
| **Decisión de la consigna** | Adicional |
| **Relacionadas** | [ADR-001](ADR-001-limites-de-los-servicios.md) (identidad), [ADR-015](ADR-015-claves-del-token-y-cuenta-de-administrador.md) (claves del token), [ADR-012](ADR-012-balanceo.md) (gateway) |

> Convenciones: **[?]** pendiente de definir · **[propuesta]** sugerido, sin confirmar.

> **Actualización 09/12/2026 (identidad):** el gateway también vacía `X-User-Id`, `X-User-Email` y `X-User-Role` en las rutas que no validan el token (por ejemplo, `/v1/productos`). Antes, en esas rutas un encabezado inventado por el cliente llegaba al servicio y, desde [ADR-022](ADR-022-busqueda-de-logs-por-cliente.md), habría quedado en los logs (`gateway/templates/default.conf.template`). En la nube, los puertos de los servicios no se publican, y `desplegar/verificar.sh` comprueba que estén cerrados.

> **Actualización 09/12/2026:** la tabla de rutas suma `/v1/disponibilidad` y `/v1/pedidos/{id}` de la capacidad publicada (contratos 1.1.0 y 1.3.0, ADR-008), que también usan `X-API-Key`.

## Contexto

La consigna pide un punto de entrada único con autenticación. ADR-001 decidió que el gateway valide el token **sin llamar a Usuarios**, para que comprar no dependa de ese servicio. El gateway es nginx gratuito, que no valida JWT por sí solo. Hasta ahora el panel usaba una clave provisoria, `X-Admin-Key`.

## Criterios

1. Cumplir ADR-001: sin llamar a Usuarios.
2. No sumar piezas que puedan fallar en cada pedido.
3. Cambiar lo menos posible a pocos días de la presentación.
4. Que un token falso no pase, aunque el atacante conozca la clave pública.

## Decisión

**El gateway valida el token con njs**, el módulo de JavaScript que ya trae la imagen de nginx. Con `auth_request`, nginx consulta un script (`gateway/njs/jwt.js`) antes de pasar el pedido.

**Qué se exige:** algoritmo RS256 (fijado en el script, no se toma del token), firma válida con la clave pública, `exp` futuro, `sub` y `email` presentes, y `role` conocido.

| Rutas | Sin token | Token inválido o vencido | Comprador | Administrador |
|---|---|---|---|---|
| Panel: `/inventario/`, `/catalogo/`, `/ventas/v1/admin/` | `401` | `401` | `403` | Pasa |
| Tienda: `/ventas/v1/compras…`, `/ventas/v1/mis-compras…` | Pasa como invitado; "Mis compras" da `401` | `401` | Pasa | Pasa |
| Capacidad publicada: `/v1/productos`, `/v1/disponibilidad`, `/v1/pedidos`, `/v1/pedidos/{id}` | Usa `X-API-Key` (ADR-008) | — | — | — |
| Lectura de la tienda: `/catalogo/v1/tienda/productos…`, `/inventario/v1/disponibilidad` | Pasa | Pasa, sin leerlo | Pasa | Pasa |
| `/ventas/v1/pagos/aviso` | Lo valida Ventas con la firma | — | — | — |
| `/usuarios/v1/registro`, `/usuarios/v1/sesiones` | Públicas | — | — | — |

- **La identidad sale solo del token:** nginx pisa los `X-User-Id`, `X-User-Email` y `X-User-Role` que mande el cliente, y en las rutas sin token los vacía.
- **Un token vencido en la tienda da `401`,** no se trata como invitado: la compra quedaría sin asociar a la cuenta.
- **El token no llega a los servicios:** nginx borra `Authorization`, porque no lo necesitan.
- **`X-Admin-Key` deja de existir.**

## Alternativas consideradas

| Alternativa | Por qué se descartó |
|---|---|
| **Servicio verificador aparte** | Más fácil de testear en Go, pero suma un contenedor y un salto en cada pedido. Si cae, cae todo el panel y la compra con cuenta. |
| **OpenResty u otro gateway con JWT incluido** | Obliga a rehacer y volver a probar el gateway a días de la presentación. |
| **nginx Plus** | Trae validación de JWT, pero es pago. |
| **Que cada servicio valide el token** | Repite la lógica en cuatro servicios, y ADR-001 la ubica en el gateway. |
| **Llamar a Usuarios para validar** | Contradice ADR-001: con Usuarios caído no se podría comprar con sesión iniciada. |

## Consecuencias

**Positivas**

- Con Usuarios caído, las sesiones iniciadas siguen funcionando (comprobado).
- No hay contenedores nuevos ni llamadas de red para validar.
- Los servicios siguen recibiendo los mismos encabezados.
- El gateway lee la clave pública en cada validación, así que cambiar las claves no debería requerir reiniciarlo (sin probar).

**Negativas aceptadas**

- **Hay lógica de seguridad en JavaScript, fuera del código Go.** Se prueba desde afuera, con `gateway/pruebas/token.mjs`.
- **Se lee y se importa la clave pública en cada pedido autenticado.** En una corrida de validación, con unos 100 pedidos por segundo y el token en todos, el p95 fue de 21 ms. No se comparó contra no validar: se revisa con las pruebas de carga (ADR-013).
- **Los servicios confían en los encabezados `X-User-*`:** quien llegue a ellos sin pasar por el gateway podría falsificarlos. Hoy no publican puertos en Docker. Se revisa en el despliegue.
- **El token no se puede revocar** antes de su vencimiento (ADR-001).

## Pendientes

- **Comparar el costo de validar** en las pruebas de carga (ADR-013).

Resueltos: el frontend guarda el token en `sessionStorage` ([ADR-017](ADR-017-frontend.md)), y en la nube el Compose no publica los puertos de los servicios (`docker-compose.cloud.yml`; lo comprueba `desplegar/verificar.sh`).

## Validación

`gateway/pruebas/token.mjs`, contra el sistema levantado (04/11/2026): 42 de 42. Ver [`gateway/readme.md`](../../gateway/readme.md).

**Sin probar:** que `Authorization` no llegue a los servicios (lo indica la configuración, no lo comprueba un test) y un pico de carga real.

---

**Si la decisión cambia:** no se borra este archivo. Se marca como *Reemplazada por ADR-YYY* y el nuevo ADR indica a cuál reemplaza y por qué hubo que revisarla.
