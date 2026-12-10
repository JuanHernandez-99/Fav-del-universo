# ADR-005 · Comunicación entre servicios

| | |
|---|---|
| **Estado** | Aceptada y validada con el sistema completo (05/11/2026). Ver "Validación". |
| **Fecha** | 09/10/2026 |
| **Decisión de la consigna** | D5 · Comunicación entre servicios |
| **Relacionadas** | [ADR-001](ADR-001-limites-de-los-servicios.md) (relaciones entre servicios), [ADR-003](ADR-003-persistencia.md) (outbox e idempotencia en la base), ADR-004 (concurrencia, Entrega 2), [ADR-008](ADR-008-contrato-propio.md) (capacidad publicada), ADR-010 (resiliencia, Entrega 2) |

> Convenciones: **[?]** pendiente de definir · **[propuesta]** sugerido, sin confirmar. Los tiempos y reintentos se probaron con caídas y demoras provocadas, no con carga real (ADR-013).

> **Actualización 10/12/2026:** el límite de pedidos del gateway (tabla de la sección 2) es por ruta:
>
> | Rutas | Clave | Límite | Por qué |
> |---|---|---|---|
> | Capacidad publicada (`/v1/*`) | Clave del grupo | 60 por minuto, ráfagas de 20 | Lo fija el contrato (ADR-008) |
> | Registro e inicio de sesión | IP | 30 por minuto, ráfagas de 10 | Frena los intentos de adivinar contraseñas (ADR-015) |
> | Tienda: listados, fichas, búsqueda, disponibilidad y "mis compras" | IP | 20 por segundo, ráfagas de 40 (`LIMITE_TIENDA`) | Una página son 2 pedidos: frena a un bot, no a varias personas detrás de la misma IP |
> | Comprar y cancelar | IP | 20 por minuto, ráfagas de 10 (`LIMITE_COMPRAS`) | Una persona compra pocas veces por minuto; cada compra reserva stock y un bot podría apartarlo todo |
> | Panel de administración y aviso de Mercado Pago | — | Sin límite | El panel exige token de administrador; el aviso lo valida la firma, y limitarlo podría perder un pago |
>
> El exceso recibe `429 LIMITE_EXCEDIDO` con `Retry-After`. En la nube la IP es la del comprador: Caddy la pasa en `X-Forwarded-For` y el gateway solo le cree a la IP fija de Caddy (`desplegar/proxy-confiable.conf`). Las pruebas de carga salen de una sola IP: para medir capacidad se suben `LIMITE_TIENDA` y `LIMITE_COMPRAS` (`loadtest/README.md`). Verificado en local: a 100 pedidos por segundo durante 3 s a la tienda, 201 de 301 recibieron `429`; en compras, el pedido 12 seguido.

> **Actualización 14/10/2026:** la capacidad publicada quedó definida en el [ADR-008](ADR-008-contrato-propio.md): **catálogo y pedidos**, servida por Catálogo y Ventas. Las opciones A y B de la Entrega 1 se descartaron. Inventario consume la capacidad de un gimnasio ([ADR-018](ADR-018-consumo-del-gimnasio-contrato-real.md)).

> **Actualización 04/11/2026:** [ADR-014](ADR-014-pagos-mails-y-orden-de-la-compra.md) resuelve los pendientes de Mercado Pago (simulador local) y de mail (Mailpit), y fija un tiempo total de 4,5 s por pedido en Ventas. Ver la validación al final.

## Contexto

La consigna (requisito 2.5) pide comunicación síncrona y asíncrona:

- **Síncrona:** timeout, manejo de errores, respuestas tardías o ausentes y política de reintentos.
- **Asíncrona:** mensajería con publicación y consumo de un evento de dominio, y tratamiento de mensajes fallidos.

ADR-001 fija qué servicios se hablan y dejó abierto si la confirmación de la reserva es un evento (`VentaPagada`) o una llamada síncrona. El SPEC deja abierto cómo se envían los mails sin bloquear la venta.

## Criterios

1. **Síncrono cuando quien llama necesita la respuesta para seguir** (por ejemplo, saber si hay stock antes de cobrar).
2. **Asíncrono cuando el efecto puede demorarse** y conviene que el emisor no dependa de que el receptor esté disponible.
3. **Una sola fuente de verdad para cada carrera.** Si dos cosas pueden pasar a la vez (pago y vencimiento), decide un solo servicio.
4. **Todo reintento es seguro:** nada se aplica dos veces.

## Decisión

### 1. Mapa de interacciones

| Interacción | Tipo | Motivo |
|---|---|---|
| Frontend → Gateway → servicios | Síncrona (HTTP/JSON) | El usuario espera la respuesta. |
| Ventas → Catálogo: precio vigente y datos de la variante | Síncrona | Hace falta para crear la venta (RN-22). |
| Ventas → Inventario: reservar | Síncrona, dentro del pedido del comprador | Ventas necesita saber si hay stock para crear la venta. |
| Ventas → Inventario: **confirmar**, liberar y descontar | Síncrona, pero fuera del pedido del usuario: Ventas guarda una tarea en la misma transacción que el cambio de la venta, y un proceso la envía con reintentos hasta que Inventario responde (ADR-004) | Un pago, una cancelación o una venta del local no se pierden si Inventario no responde. **Confirmar pasa a ser síncrono** con Inventario, que decide la carrera con el vencimiento (ver punto 4). |
| Ventas → Mercado Pago: crear el pago | Síncrona | El comprador espera ser redirigido. |
| Mercado Pago → Gateway → Ventas: aviso del pago | Síncrona (webhook) | Lo inicia Mercado Pago. |
| Ventas → proveedor de mail | Asíncrona dentro de Ventas | No debe bloquear la venta (punto 6). |
| Inventario → Ventas: `ReservaVencida` | **Evento** (RabbitMQ) | El vencimiento ocurre sin que nadie lo pida; Ventas reacciona cuando puede. |
| Catálogo → Inventario: `VarianteCreada` **[propuesta]**, sin implementar | **Evento** | Crear un producto no debe depender de que Inventario esté disponible. Hoy la variante aparece en Inventario con su primer ingreso. |
| Catálogo → índice de búsqueda | **Evento** | Se tolera un retraso acotado (ADR-006). |
| Grupo de proveedores → Gateway → Catálogo y Ventas | Síncrona | Según el contrato publicado (ADR-008). |

El evento de dominio que pide la consigna es **`ReservaVencida`**: lo publica Inventario y lo consume Ventas.

### 2. Llamadas síncronas: tiempos y reintentos

| Llamada | Timeout | Reintentos | Cuándo se reintenta | Protección extra |
|---|---|---|---|---|
| Gateway → cualquier servicio | 5 s | No | — | Límite de pedidos por IP o por grupo, según la ruta (Actualización 10/12/2026) |
| Ventas → Catálogo (precio) | 1 s | 1 | Timeout, conexión rechazada, 502, 503, 504 | Es una lectura: reintentar no tiene efectos |
| Ventas → Inventario (reservar, liberar, confirmar, descontar) | 2 s | 2 (3 intentos en total), con espera de 200 ms y 400 ms más un componente aleatorio | Timeout, conexión rechazada, 502, 503, 504 | Clave de idempotencia en cada operación |
| Ventas → Mercado Pago (crear pago) | 5 s | No: se reintenta la compra entera con la misma `Idempotency-Key`, que retoma solo el pago (ADR-014) | — | Circuit breaker: se abre tras 5 fallas seguidas y prueba de nuevo a los 30 s |
| Ventas → proveedor de mail | 10 s | 5, con espera creciente (1, 5, 15, 30 y 60 min) | Cualquier falla | Fuera de la transacción de la venta |

**Nunca se reintenta un error de negocio** (`4xx`, como sin stock o reserva vencida): la respuesta es definitiva.

**Mercado Pago:** Ventas no reintenta crear el pago. Si no responde, la venta queda creada y responde `503`; el reintento del comprador, con la misma clave, retoma solo el pago (ADR-014).

### 3. Respuestas tardías o ausentes

- **Timeout al reservar:** la reserva pudo haberse hecho o no. El reintento usa **la misma clave de idempotencia**, así que si ya existía, Inventario devuelve la misma reserva.
- **Si se agotan los reintentos:** Ventas no crea la venta y muestra un error claro (HU-11.9). Si la reserva igual se había hecho, **vence sola** a los 20 minutos o a las 48 horas: nunca queda stock bloqueado para siempre.
- **Respuesta que llega después del timeout:** se descarta. Quien llamó ya decidió con el reintento, que es idempotente.

### 4. Confirmación de la reserva: síncrona, decidida por Inventario

Al aprobarse el pago (aviso de Mercado Pago o confirmación de la transferencia por el administrador):

1. Ventas registra el pago aprobado y una tarea "confirmar reserva" **en la misma transacción**. Al webhook le responde enseguida.
2. Un proceso de Ventas toma la tarea y llama a Inventario: `confirmar(reserva)`, con la clave de idempotencia de la venta.
3. Inventario confirma **solo si la reserva no venció**, en una transacción. Si coinciden la confirmación y el vencimiento, gana una sola (CU-02.b).
4. Según la respuesta:
   - **Confirmada:** la venta pasa a *Pagada* y se envían los mails.
   - **`RESERVA_VENCIDA`:** la venta pasa a *A verificar* y se avisa al administrador (RN-14).
   - **Inventario no responde:** la tarea se reintenta (punto 2) hasta que responda. La venta sigue *Pendiente de pago* mientras tanto.

**Por qué no el evento `VentaPagada`:** con el evento, Ventas marcaría la venta como *Pagada* antes de saber si la reserva seguía vigente. Si la reserva vencía mientras el evento esperaba en la cola, el sistema quedaba con una venta pagada y el stock liberado, y había que compensar. Con la llamada síncrona, Inventario es el único que decide la carrera entre pago y vencimiento.

### 5. Eventos asíncronos

| Aspecto | Decisión |
|---|---|
| Broker | RabbitMQ. Mensajes persistentes y colas durables. |
| Publicación | **Transactional outbox:** el evento se guarda en la tabla outbox en la misma transacción que el cambio, y un proceso lo publica después (cada 1 s). Si RabbitMQ está caído, los eventos esperan en el outbox. |
| Garantía de entrega | **Al menos una vez.** Un evento puede llegar repetido. |
| Consumidores | **Idempotentes:** guardan el id del mensaje en una tabla de procesados, en la misma transacción que su efecto. Si el id ya está, lo descartan. |
| Mensajes fallidos | 3 reintentos con espera. Después van a una **cola de mensajes fallidos (DLQ)** por consumidor, donde quedan para revisarlos. La cantidad de mensajes en la DLQ es una métrica con alerta (ADR-011). |
| Formato | Sobre común: `id`, `tipo`, `version`, `ocurridoEn`, `correlationId` y `datos`. Agregar campos es compatible; quitar o cambiar uno exige una versión nueva del evento. |

| Evento | Publica | Consume | Datos | Efecto |
|---|---|---|---|---|
| `ReservaVencida` | Inventario | Ventas | `reservaId` y la referencia que Ventas envió al reservar (Inventario no conoce las ventas) | La venta pasa a *Vencida*. Si ya no está *Pendiente de pago*, no hace nada. |
| `VarianteCreada` **[propuesta]** | Catálogo | Inventario | `varianteId` | Crea el stock en 0 en ambos canales. Si ya existe, no hace nada. |
| `ProductoCambiado` | Catálogo | Catálogo (indexador) | `productoId` y `version` | Aplica al índice el estado actual del producto, si la versión es mayor (ADR-006). |

### 6. Mails sin bloquear la venta

Ventas no envía el mail dentro de la transacción de la venta. Guarda el mail pendiente en el **registro de mails**, en la misma transacción que el cambio de estado. Un proceso de Ventas lo envía después, con los reintentos del punto 2. Agotados los intentos, queda como fallido y la venta no se afecta (HU-20.5).

Si el proceso se cae entre enviar el mail y marcarlo como enviado, al volver lo reenvía: puede llegar **un mail duplicado**. Es la limitación aceptada en HU-20.4.

### 7. Correlación

Cada pedido lleva un identificador de correlación (`X-Correlation-Id`). Si no viene, lo crea el gateway. Viaja en cada llamada síncrona y en el sobre de cada evento, y aparece en todos los logs (ADR-011).

## Alternativas consideradas

| Alternativa | Por qué se descartó |
|---|---|
| **Confirmar la reserva con el evento `VentaPagada`** | Era la propuesta inicial. Deja la carrera entre pago y vencimiento repartida en dos servicios y obliga a compensar (punto 4). |
| **Todo síncrono** (también vencimientos y variantes nuevas) | Inventario tendría que llamar a Ventas al vencer una reserva, y Catálogo a Inventario al crear una variante. La caída de uno bloquearía al otro. Además, la consigna exige mensajería. |
| **Reservar por evento** | El comprador tiene que saber en el momento si hay stock, antes de pagar. |
| **Publicar directo a RabbitMQ, sin outbox** | Si el broker falla después de guardar el cambio, el evento se pierde. |
| **Garantía "exactamente una vez"** | RabbitMQ no la ofrece de punta a punta. Se obtiene el mismo efecto con entrega al menos una vez y consumidores idempotentes. |
| **Reintentos sin límite o sin espera** | Ante una caída, multiplican la carga sobre el servicio que ya está fallando. |
| **Enviar el mail dentro de la transacción de la venta** | Si el proveedor de mail tarda o falla, la venta queda bloqueada o se pierde. |
| **Kafka en lugar de RabbitMQ** | Con un volumen tan bajo, no justifica su costo de operación. RabbitMQ resuelve colas, reintentos y DLQ. |

## Consecuencias

**Positivas**

- Una compra no queda a medias: los reintentos son idempotentes y las reservas huérfanas vencen solas.
- Inventario decide sola la carrera entre pago y vencimiento.
- La caída de RabbitMQ no frena lo síncrono: los eventos esperan en el outbox.
- La caída del proveedor de mail no afecta las ventas.

**Negativas aceptadas**

- **Si Inventario está caído cuando llega un pago aprobado,** la venta queda *Pendiente de pago* hasta que Inventario vuelva. Si mientras tanto vence la reserva, termina en *A verificar* (RN-14).
- **Ventas depende de forma síncrona de Catálogo e Inventario para vender.** Se acota con timeouts y errores claros (ADR-010).
- **Efectos asíncronos demorados:** si RabbitMQ cae, se atrasan el paso a *Vencida* y el índice de búsqueda.
- **Mails posiblemente duplicados** en una ventana de falla (HU-20.4).
- **Más piezas para operar y probar:** outbox, procesos de publicación y envío, tablas de procesados y DLQ en cada servicio que publica o consume.

## Pendientes

- **Resueltos en ADR-014:** el entorno local usa un simulador de Mercado Pago que envía el aviso firmado, y los mails van a Mailpit.
- **`VarianteCreada`:** sin implementar. La consigna pide un evento de dominio (`ReservaVencida`) y no hace falta para que el sistema funcione: Inventario registra la variante con su primer ingreso, y hasta entonces figura con 0 unidades.
- **Valores de timeouts y reintentos:** se probaron con caídas y demoras provocadas; con carga, solo hasta el límite que midió ADR-013.

## Validación

### Entrega 2

Contrastado con el código de Inventario, el gateway y el mock de Ventas. Las filas "Confirmación", "Outbox" y "Consumo idempotente" quedaron superadas por la validación con Ventas real, más abajo.

| Punto del ADR                                          | Resultado                                                                                                                                                                  |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Confirmación síncrona entre Ventas e Inventario        | **Implementada** en Inventario (`POST /v1/reservas/{id}/confirmar`).                                                                                                          |
| Timeouts                                               | Gateway: 5 s de lectura y 1 s de conexión. Inventario: 4 s por pedido, 3 s de conexión y 5 s de lectura/escritura a la base. Gimnasio: 2 s (hoy 3 s, ADR-018). Mock de Ventas: 2 s por intento. |
| Reintentos                                             | Mock de Ventas: 3 intentos con 0, 200 y 400 ms más variación, solo ante 502/503/504 o error de red, nunca ante 4xx. Gimnasio: reintentos persistidos en la base (5 s hasta 5 min). |
| Idempotencia                                           | **Implementada** con encabezado `Idempotency-Key` y huella del pedido; clave reutilizada con otro cuerpo devuelve `409`.                                                      |
| Identificador de correlación                           | **Implementado:** lo toma o genera el gateway (`$request_id`), lo propagan los servicios y se guarda en el outbox. Ver ADR-011.                                                |
| Outbox                                                 | En la Entrega 2 era parcial (sin publicador). Hoy está **implementado**: se escribe en la misma transacción y un proceso publica a RabbitMQ. No tiene columna `version`; el sobre del evento la completa al publicar. |
| Consumo idempotente y DLQ                              | En la Entrega 2 no estaban. Hoy están **implementados en Ventas**; Inventario no consume eventos.                                                                           |

### Validación con Ventas real (04/11/2026)

| Punto del ADR | Resultado |
|---|---|
| Confirmación síncrona | **Implementada:** tarea guardada con el pago y ejecutada por un proceso. Con la reserva vencida, la venta queda *A verificar*. |
| Outbox | **Implementado:** un proceso de Inventario publica a RabbitMQ con confirmación del broker. Con RabbitMQ detenido se puede comprar y, al volver, el evento llega. Sigue sin columna `version`: el sobre la agrega al publicar. |
| Consumo idempotente y DLQ | **Implementados** en Ventas. Un mensaje inválido terminó en `ventas.reserva-vencida.dlq`. La alerta `MensajesEnColaDeFallidos` avisa de los mensajes en una DLQ (ADR-011). |
| Reintentos del punto 2 | Implementados, dentro de los 4,5 s por pedido (ADR-014). |

### Respuesta tardía: Inventario colgado (05/11/2026)

Con las dos réplicas de Inventario congeladas (`docker compose pause inventario`: aceptan la conexión pero no responden), por el gateway:

| Paso | Resultado |
|---|---|
| Compra por transferencia | `503 NO_DISPONIBLE` con `Retry-After: 2`, a los **4,5 s**: el corte de Ventas, antes que los 5 s del gateway. En los logs, tres intentos a Inventario con espera de 210 ms y 450 ms |
| Ventas creadas | Ninguna |
| Unidades reservadas al descongelar | Ninguna de más: la respuesta tardía no dejó una reserva suelta |
| Reintento con la misma clave | `201`, una sola reserva; un tercer envío devuelve la misma venta |
| Inventario después | Docker lo marcó *unhealthy* mientras estuvo congelado y volvió a *healthy* solo |

**No probado:** una respuesta que llega después del corte y sí aplica la reserva. Si pasara, la reserva vencería sola (punto 3) o la recuperaría el reintento con la misma clave (ADR-014).

### Errores del gateway (05/11/2026)

Sin réplicas que respondan, el gateway responde `503 NO_DISPONIBLE` en JSON con `Retry-After`, como el contrato, y no el `502` o `504` de nginx (ADR-010, `gateway/pruebas/errores.mjs`).

**Problema detectado y resuelto por ADR-014:** los reintentos del mock de Ventas y los del gateway se sumaban, y el tiempo total podía superar los 5 s del gateway (ADR-010). Ventas real corta cada pedido a los 4,5 s.
