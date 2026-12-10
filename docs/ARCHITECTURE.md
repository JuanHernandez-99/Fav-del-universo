# Arquitectura — FAV Tienda Online

> **Versión 0.9** · 09/12/2026 · Documento vivo.
>
> Convenciones: **[?]** pendiente de definir · **[propuesta]** sugerido, a validar en el ADR correspondiente · _previsto_: forma parte del diseño pero se implementa en una entrega posterior.
>
> El alcance funcional (reglas, historias y casos de uso) está en [`SPEC.md`](../SPEC.md). Las decisiones se justifican en [`docs/adr/`](adr/).
>
> **Cambios en 0.9:** se corrige lo que no coincidía con el código: datos de Inventario (§4), reconstrucción del índice (§5), caída del motor de búsqueda (§8), carpetas (§13) y estados de los ADR (§14). Se suman los pendientes abiertos de los ADR (§15) y se describen los diagramas actualizados (§2 y §3). Búsqueda de logs por cliente (ADR-021, §10).
>
> **Cambios en 0.8:** se actualiza lo implementado: caché con Memcached, búsqueda con Elasticsearch, frontend, logs en MySQL con track id y despliegue en Azure. Se corrigen las referencias a lo que ya no está pendiente.
>
> **Cambios en 0.7:** la cátedra asignó los grupos. La capacidad publicada es **catálogo y pedidos** (Catálogo y Ventas) y se consume la capacidad de un **gimnasio** desde Inventario (§6). Las opciones A y B quedan descartadas (ADR-008).
>
> **Cambios en 0.6:** Inventario pasa a usar arquitectura hexagonal (§4 y §13). La tabla de servicios se separa del estilo interno de cada uno.
>
> **Cambios en 0.5:** la capacidad publicada pasa a ser una de dos opciones, A (reserva de cupos, en Inventario) o B (envío de emails, en Ventas), sin servicios nuevos (§6). La reserva se confirma con una llamada síncrona a Inventario y desaparece el evento `VentaPagada` (ADR-005).
>
> **Cambios en 0.4** (ADR-001): identidad del comprador en el token, carrito en el navegador y vista de stock del panel compuesta en el frontend.

---

## 1. Visión general

El sistema se organiza en **cuatro microservicios en Go**, cada uno con **su propia base de datos**, detrás de un **API Gateway**, con un **frontend web** como único punto de interacción del usuario:

| Componente       | Qué resuelve                                                                                                 | Base de datos |
| ---------------- | ------------------------------------------------------------------------------------------------------------ | ------------- |
| **Catálogo**     | Qué se vende y cómo se muestra: productos, variantes, fotos, categorías, precios y promociones.              | MongoDB       |
| **Inventario**   | Cuántas unidades hay y dónde: stock online y físico, reservas, transferencias y ajustes.                     | MySQL         |
| **Ventas**       | Las ventas online y del local, sus pagos (Mercado Pago y transferencia), sus estados y los mails.            | MySQL         |
| **Usuarios**     | Registro, inicio de sesión, emisión del token y roles (comprador y administrador).                           | MySQL         |
| **API Gateway**  | Punto de entrada único: autenticación, ruteo y control de tráfico.                                           | —             |
| **Frontend web** | Tienda para el comprador y panel para el administrador. Guarda el carrito en el navegador. React con Vite (ADR-017). | —             |

Cada servicio es dueño de sus datos y nadie accede a la base de otro: la información se obtiene por su API o por sus eventos (_Database per Service_).

## 2. Diagrama de contexto

Muestra el sistema como una caja y con quién interactúa.

![Diagrama de contexto: el comprador registrado, el comprador invitado y el administrador usan el Sistema FAV. El sistema crea pagos en Mercado Pago y recibe su aviso, y envía mails por SMTP; los dos están simulados (ADR-014). El grupo de proveedores ve el catálogo y la disponibilidad, hace pedidos y consulta su estado. El gimnasio ve el catálogo y la disponibilidad, sin pedidos, y FAV consulta su stock y le registra reposiciones.](diagrams/contexto.png)

Fuente editable: [`diagrams/contexto.drawio`](diagrams/contexto.drawio). Los sistemas punteados están simulados en este TP; el gimnasio es real: en la nube Inventario usa su API, y en local, un mock ([ADR-018](adr/ADR-018-consumo-del-gimnasio-contrato-real.md)).

## 3. Diagrama de contenedores

Muestra las piezas desplegables dentro del sistema y cómo se comunican.

![Diagrama de contenedores: el comprador y el administrador entran al API Gateway (nginx con njs), que sirve el frontend (React con Vite) y rutea a Usuarios, Catálogo (2 réplicas), Inventario (2 réplicas) y Ventas (1 réplica), cada uno con su propia base (MySQL o MongoDB). En la nube, Caddy está delante del gateway y solo pasa directo al simulador de Mercado Pago la página de pago. Ventas llama a Catálogo e Inventario por el puerto interno 8081 del gateway, crea pagos en el simulador de Mercado Pago, que avisa el resultado al gateway, y envía mails a Mailpit. Por RabbitMQ, Inventario publica ReservaVencida, que consume Ventas, y Catálogo publica ProductoCambiado, que consume su propio indexador. Catálogo usa Memcached y Elasticsearch. usuarios-init genera las claves del token, catalogo-init prepara la base de Catálogo y mysql-logs-init aplica las migraciones de la base de logs. Prometheus, Alertmanager, Grafana y la base de logs forman la observabilidad. El grupo de proveedores y el gimnasio entran por el gateway, y Inventario llama a la API del gimnasio.](diagrams/contenedores.png)

Fuente editable: [`diagrams/contenedores.drawio`](diagrams/contenedores.drawio). Los bordes punteados son contenedores que simulan un sistema externo. Las flechas de métricas y logs de cada servicio no se dibujan. Al pie del diagrama, una tabla relaciona cuatro historias con los contenedores que intervienen.

**Actualización 10/12/2026:** los tres `.drawio` están al día con el código y sus `.png` reexportados. Lo que el diagrama no muestra: los límites de pedidos por grupo y por IP del gateway, y los timeouts y reintentos de cada llamada (§6 y §8).

El diagrama de estados de la venta ([`diagrams/estados.drawio`](diagrams/estados.drawio)) incluye las entradas a *A verificar* desde *Pendiente* (reserva vencida al confirmar) y desde *Cancelada* o *Vencida* (llega un pago), y el pago rechazado que deja la venta *Cancelada*.

**Cómo se actualizan:** se edita el `.drawio` (en [draw.io](https://app.diagrams.net) o con la extensión de VS Code) y se vuelve a exportar el `.png` con el mismo nombre. El `.png` es lo que se ve en GitHub; el `.drawio` es la fuente.

## 4. Servicios, responsabilidades y datos

| Servicio | Responsabilidad | Datos que posee |
|---|---|---|
| Catálogo | Productos, variantes, fotos, categorías, precios base, promociones y publicación. Calcula el precio vigente. Expone el catálogo al grupo de proveedores. | Productos con sus variantes, promociones |
| Inventario | Stock por variante y canal, reservas con vencimiento, transferencias, ingresos, ajustes y movimientos. Consulta y repone el stock en consignación del gimnasio. | Stock, reservas, movimientos (incluidas las salidas a consignación), reposiciones pendientes, outbox. |
| Ventas | Ventas online y del local, estados, pagos (Mercado Pago y transferencia) y envío de mails. Recibe los pedidos del grupo de proveedores. | Ventas (con el id y el email del comprador, o el grupo externo que compró), ítems, pagos, tareas pendientes hacia Inventario, registro de mails, mensajes procesados. |
| Usuarios | Registro, inicio de sesión, emisión del token (id, email y rol) y roles. | Usuarios, hash de contraseña, rol |

### Estilo interno de cada servicio (D2)

| Servicio | Estilo | Por qué |
|---|---|---|
| Catálogo | **Capas**: Handler → Service → Repository | Pocas reglas: casi todo es alta, edición y lectura de productos por un solo administrador. La única regla con peso es el precio vigente con promociones, y entra en la capa de servicio. La carga de lectura se resuelve con caché e índice, no con la estructura interna. Solo la búsqueda por texto sale del índice de Elasticsearch (ADR-006); el resto de las lecturas, de MongoDB o de la caché. |
| Usuarios | **Capas** | Registro, inicio de sesión y emisión del token. El email único lo garantiza la base y no hay proveedores externos que puedan cambiar. Puertos y adaptadores agregarían piezas sin una variación que proteger. |
| Ventas | **Hexagonal** | Tiene el ciclo de estados de la venta, con transiciones que no pueden saltearse ni repetirse (no cobrar dos veces). Depende de varios sistemas externos que pueden cambiar: Mercado Pago, el servidor de mail, RabbitMQ y las APIs de Catálogo e Inventario. Recibe pedidos por varias entradas: comprador, administrador, aviso de Mercado Pago y eventos. Los puertos permiten probar las reglas con adaptadores falsos y cambiar un proveedor sin tocar el núcleo. |
| Inventario | **Hexagonal** | Tiene las reglas más críticas del sistema: no vender de más, reservar todo o nada, transferir sin dejar stock negativo y las transiciones de la reserva (activa, confirmada, liberada, vencida). Recibe pedidos por varias entradas: Ventas, el panel, los otros grupos (disponibilidad) y los procesos de fondo que vencen reservas, envían reposiciones y publican eventos. Y consume la capacidad del gimnasio (D9), un proveedor cuyo contrato no controlamos. La carrera entre dos reservas la resuelve la base con una actualización condicional: el puerto del repositorio expresa la operación completa ("reservar si alcanza") y el adaptador de MySQL la hace atómica. El núcleo valida el resto de las reglas. |

Con esto se cumplen las dos arquitecturas internas distintas que pide la consigna: **capas** (Catálogo y Usuarios) y **hexagonal** (Ventas e Inventario). El criterio sigue el apunte de estilos de backend: capas cuando hay pocas reglas y consultas sencillas; hexagonal cuando hay invariantes de negocio o el núcleo depende de proveedores externos que pueden cambiar.

### Qué no hace cada servicio

- **Catálogo** no sabe cuántas unidades hay: la disponibilidad es de Inventario.
- **Inventario** no conoce precios, compradores ni nombres de productos: solo ids de variante, cantidades y canales.
- **Ventas** no modifica stock directamente: se lo pide a Inventario.
- **Usuarios** no conoce ventas: Ventas guarda la referencia al comprador.
- **El gateway** no tiene lógica de negocio ni compone respuestas de varios servicios.

### Por qué estos límites

Se resumen acá y se justifican en el [**ADR-001 (D1)**](adr/ADR-001-limites-de-los-servicios.md):

- **Catálogo e Inventario están separados** porque tienen cargas y garantías distintas: el catálogo se lee mucho y tolera unos segundos de atraso; el stock no puede venderse de más ni perder unidades. Separarlos permite escalar y cachear el catálogo sin tocar el stock, y deja la reserva y la transferencia contenidas en un solo servicio.
- **Los pagos están dentro de Ventas**, como adaptador hacia Mercado Pago, porque no hay reglas de pago propias que justifiquen otro servicio.
- **No hay servicio de notificaciones:** Ventas envía los mails mediante un puerto propio. Si en el futuro hace falta, el adaptador de mail se puede extraer a un servicio sin cambiar la lógica de negocio.
- **Las integraciones con otros grupos no suman servicios:** el catálogo se expone desde Catálogo, los pedidos entran a Ventas y la consignación sale desde Inventario. Cada una es una entrada o salida aparte, que se puede desactivar cuando el sistema pase al cliente.
- **No hay servicio de carrito:** el carrito no reserva stock, así que no tiene reglas ni garantías. Vive en el navegador y se envía completo a Ventas al comprar, que vuelve a validar precio, publicación y stock.
- **Ventas no consulta a Usuarios:** la identidad del comprador llega en el token (ver §6). Comprar no depende de que Usuarios esté disponible.
- **Inventario no copia datos de Catálogo:** la vista de stock del panel la compone el frontend con datos de los dos servicios.

## 5. Propiedad de los datos

| Dato                                 | Dueño                                                               | Quién más lo usa y cómo                                                                                                                                                                                                                                                         |
| ------------------------------------ | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Producto, variante, fotos, categoría | Catálogo                                                            | Inventario conoce solo el identificador de la variante. Ventas guarda una copia de nombre, talle, color y precio en cada venta, para que una venta registrada conserve su precio (HU-05). El frontend del panel los combina con el stock de Inventario (HU-09). |
| Precio base y promociones            | Catálogo                                                            | Ventas consulta el precio vigente al momento de comprar.                                                                                                                                                                                                        |
| Stock, reservas y movimientos        | Inventario                                                          | Ventas reserva, libera y descuenta mediante su API. El panel consulta el stock por ids de variante. La tienda consulta las unidades online disponibles con `GET /v1/disponibilidad`, sin físico ni reservadas.                                                                                          |
| Venta, ítems, pagos y estados        | Ventas                                                              | El comprador registrado los consulta a través del gateway; se filtran por su id de usuario.                                                                                                                                                                                     |
| Usuario, credenciales y rol          | Usuarios                                                            | El gateway valida el token. Ventas recibe el id y el email del comprador desde el token y los guarda en cada venta.                                                                                                                                                             |
| Carrito                              | Frontend (navegador del comprador)                                  | No llega al backend hasta que el comprador aprieta "Comprar".                                                                                                                                                                                                                   |
| Pedidos de grupos externos | Ventas (la venta) e Inventario (el stock apartado) | Se identifican por la clave del grupo. Se registran como ventas con el canal *grupo externo*. |
| Stock en consignación | Gimnasio | FAV lo consulta por su API. Inventario registra las salidas a consignación y las reposiciones. |
| Índice de búsqueda                   | Modelo de lectura derivado                                          | No es fuente de verdad: se reconstruye a partir de MongoDB de Catálogo. No guarda disponibilidad (ADR-006).                                                                                                                                                                                                       |
| Caché                                | Copia temporal                                                      | No es fuente de verdad: puede estar ausente o vencida.                                                                                                                                                                                                                          |

**Una base de datos por servicio:** cada servicio tiene su propia instancia (un contenedor MongoDB para Catálogo y un contenedor MySQL para cada uno de Inventario, Ventas y Usuarios). Así lo pide la cátedra, y además la caída de una base afecta solo a su servicio. Se justifica en el **ADR-003 (D3)**.

## 6. Comunicaciones

### Identidad entre el gateway y los servicios

Al iniciar sesión, Usuarios emite un JWT con `sub` (id), `email`, `role`, `iat` y `exp`. En cada pedido, el gateway valida la firma y el vencimiento **sin llamar a Usuarios**, descarta los encabezados de identidad que vengan del cliente y reenvía `X-User-Id`, `X-User-Email` y `X-User-Role` a los servicios, que confían en ellos solo dentro de la red interna. Firma RS256 (Usuarios firma con la clave privada; el gateway verifica con la pública) y vencimiento de 1 hora, sin refresh token en v1. Se justifica en el **ADR-001**, y las claves y la validación, en los **ADR-015 y ADR-016**.

### Síncronas (HTTP)

| Origen → destino                                         | Para qué                                                                                          | Protección                                                                          | Si falla o no responde a tiempo                              |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Frontend → Gateway → servicios                           | Todas las operaciones del usuario                                                                 | Token validado en el gateway; límite de pedidos por IP (ADR-005)                                         | Error claro en la interfaz                                   |
| Frontend (tienda) → Catálogo e Inventario | Ver productos y si hay stock: son dos pedidos y el frontend junta las respuestas | Rutas públicas de solo lectura | Si falla Inventario, se ven los productos sin saber si hay stock |
| Frontend (panel) → Catálogo e Inventario                 | Vista de stock por producto y filtro _stock a corregir_: el frontend junta variantes y cantidades | Token de administrador                                                              | Si falla Catálogo, error claro en lugar de datos incompletos |
| Ventas → Catálogo                                        | Precio vigente al comprar                                                         | Timeout                                                                             | No se puede iniciar la compra; error claro                   |
| Ventas → Inventario                                      | Reservar, liberar, confirmar al pagar y descontar stock                                           | Timeout, reintento acotado solo ante fallas transitorias, clave de idempotencia     | Error claro; no queda una venta ni una reserva a medias      |
| Ventas → Mercado Pago                                    | Crear el pago                                                                                     | Timeout y circuit breaker                                                           | La compra no avanza y la reserva vence sola                  |
| Mercado Pago → Gateway → Ventas                          | Aviso del resultado del pago                                                                      | Procesamiento idempotente                                                           | El proveedor reintenta el aviso; el simulador lo hace durante unos 9 min (ADR-014). Sin conciliación |
| Ventas → proveedor de mail                               | Enviar mails                                                                                      | Envío fuera de la transacción de la venta, con reintentos           | Se registra como fallido; la venta no se afecta              |
| Grupo de proveedores → Gateway → Catálogo y Ventas | Ver el catálogo y hacer pedidos (capacidad publicada) | Clave por grupo, clave de idempotencia, límite de pedidos por grupo | Errores definidos en el contrato |
| Grupo del gimnasio → Gateway → Catálogo e Inventario | Ver el catálogo y la disponibilidad (capacidad publicada, sin pedidos) | Clave propia y límite por grupo | Errores definidos en el contrato |
| Inventario → Gimnasio | Consultar su stock de FAV y registrar reposiciones (capacidad consumida) | Timeout, reintentos con la misma clave y circuit breaker (ADR-018) | La reposición queda pendiente y se reintenta; el panel muestra que los datos del gimnasio no están disponibles |

Los valores concretos de timeouts y reintentos se definen en el **ADR-005 (D5)**.

### Capacidad publicada: catálogo y pedidos

El grupo de proveedores ve el catálogo de FAV y le hace pedidos para sí mismo, como un comprador mayorista.

| Operación | Servicio | Qué hace |
|---|---|---|
| `GET /v1/productos` | Catálogo | Productos publicados con sus variantes y el precio vigente. No informa stock. |
| `GET /v1/disponibilidad` | Inventario | Unidades online sin reservar por variante. También para el grupo del gimnasio, con su clave (contrato 1.1.0). |
| `POST /v1/pedidos` | Ventas | Pide el precio a Catálogo, aparta el stock online en Inventario por 48 horas (todo o nada) y registra la venta *Pendiente de pago* por transferencia. Desde ahí sigue como una compra por transferencia (CU-02). |
| `GET /v1/pedidos/{pedidoId}` | Ventas | Estado vigente del pedido (contrato 1.3.0): `PENDIENTE_DE_PAGO`, `PAGADO`, `VENCIDO` o `A_VERIFICAR`. Solo ventas del canal *grupo externo*. FAV no envía avisos: el grupo consulta. |

Contrato: [`catalogo-pedidos-v1.openapi.yaml`](contracts/catalogo-pedidos-v1.openapi.yaml). Uso, errores y ejemplos en [`contracts/README.md`](contracts/README.md). Se justifica en el **ADR-008 (D8)**.

### Capacidad consumida: venta en consignación en un gimnasio

La integración con el gimnasio va en los dos sentidos:

```
FAV consume:   Panel → Gateway → Inventario ──(X-API-Key)──► API de consignaciones del gimnasio
FAV publica:   Tienda del gimnasio ──(X-API-Key)──► Gateway → Catálogo (productos) e Inventario (disponibilidad)
```

El gimnasio vende ropa de FAV y se queda con una comisión. **Inventario** llama a su API para consultar cuánto stock de FAV le queda y para registrar reposiciones. Al reponer, Inventario descuenta el stock físico y guarda una *reposición pendiente* en la misma transacción (con outbox); un proceso la envía al gimnasio con una clave de idempotencia y la reintenta si el resultado es incierto. Solo un rechazo definitivo devuelve las unidades al stock físico: un `401`, `403` o `409` no.

Inventario lo hace con un adaptador de salida que traduce el modelo del gimnasio al de FAV. Contrato: [`externos/gimnasio/`](contracts/externos/gimnasio/). Se justifica en el **ADR-018 (D9)**, que reemplaza al ADR-009. En la nube usa la API real del gimnasio (desde noviembre de 2026); en local, el mock.

### Asíncronas (RabbitMQ, con transactional outbox)

| Evento                                         | Publica               | Consume                              | Efecto                                             |
| ---------------------------------------------- | --------------------- | ------------------------------------ | -------------------------------------------------- |
| `ReservaVencida`                               | Inventario            | Ventas                               | Pasa la venta a _Vencida_.                         |
| `VarianteCreada` **[propuesta]**, sin implementar | Catálogo           | Inventario                           | Registraría la variante con stock 0 en ambos canales. Hoy Inventario la registra con su primer ingreso. |
| `ProductoCambiado` | Catálogo | Catálogo (indexador) | Actualiza el índice de búsqueda (ADR-006). |

- **Consumidores idempotentes:** procesar dos veces el mismo mensaje tiene el mismo efecto que procesarlo una vez.
- **Mensajes que no se pueden procesar:** después de agotar los reintentos van a una cola de mensajes fallidos (DLQ), donde quedan para revisarlos.
- **Si RabbitMQ no está disponible:** los eventos quedan guardados en el outbox de cada servicio y se publican cuando vuelve. Lo síncrono sigue funcionando.

## 7. Operaciones críticas

Las dos operaciones que no pueden duplicarse ni perder información (requisito 2.8) viven en **Inventario**:

- **Reserva de stock online** (CU-01, CU-02): nunca reservar más de lo disponible, ni dos veces la misma compra.
- **Transferencia entre stocks** (CU-03): restar y sumar en una sola transacción, sin quedar negativo ante operaciones concurrentes.

La venta del local es la excepción deliberada: no se bloquea si el stock físico registrado es insuficiente, porque la prenda puede estar en el local aunque el registro esté mal. En ese caso el stock físico queda en negativo y la variante se marca como _stock a corregir_ (SPEC, RN-06 y RN-25). El stock online nunca queda negativo.

El tratamiento de concurrencia, duplicados y fallas parciales se detalla en el **ADR-004 (D4)**.

## 8. Comportamiento ante fallas

Si algo se cae, lo demás tiene que seguir funcionando y tiene que poder saberse qué pasó. Este es el comportamiento esperado; se justifica en el **ADR-010 (D10)**. Se comprobó con caídas provocadas solo en parte: gimnasio, una réplica de Inventario y su base ([POSTMORTEM](POSTMORTEM.md)), Inventario colgado (ADR-005), la venta del local con Inventario detenido, Mercado Pago y RabbitMQ (ADR-014), Elasticsearch (ADR-006) y Memcached (ADR-019). El resto de las filas es el diseño, sin ensayar.

| Se cae                                  | Sigue funcionando                                                                                                                        | Deja de funcionar                                                                                       | Cómo se contiene                                                    |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Una réplica de Catálogo                 | Todo: la otra réplica atiende                                                                                                            | —                                                                                                       | Balanceo con verificación de disponibilidad (D12)                   |
| Catálogo (todas las réplicas)           | Iniciar sesión, panel de ventas; venta del local con el monto cargado a mano                                             | Navegar, buscar, comprar online, ver el stock con nombres en el panel y la capacidad publicada (catálogo y pedidos)                                  | Timeout desde Ventas; error claro                                   |
| Inventario | Navegar y buscar, sin saber si hay stock; registrar ventas del local (el descuento del stock físico queda pendiente) | Comprar online, ver y mover stock, pedidos de grupos externos, reponer al gimnasio | Timeout y reintento acotado; nunca queda una venta a medias. Ventas guarda la venta del local junto con la tarea de descontar y la reintenta (hasta 1 min entre intentos) hasta que Inventario responda (ADR-005) |
| Ventas | Navegar, buscar, gestionar productos y stock | Comprar, registrar ventas, ver pedidos, pedidos de grupos externos | El gateway devuelve un error claro |
| Un pico de pedidos del grupo de proveedores | Todo | — | Límite de pedidos por grupo: el exceso recibe `429` |
| Un bot o script que satura la tienda o las compras desde una IP | Todo, para el resto de los clientes | — | Límite de pedidos por IP: el exceso recibe `429` (ADR-005) |
| El gimnasio | Todo lo de FAV | Ver el stock del gimnasio y enviarle reposiciones | Timeout y circuit breaker; las reposiciones pendientes se envían cuando vuelve |
| Usuarios                                | Navegar, buscar, comprar como invitado y las sesiones ya iniciadas, porque el gateway valida el token sin consultar a Usuarios (ADR-001) | Iniciar sesión y registrarse                                                                            | —                                                                   |
| RabbitMQ                                | Todo lo síncrono                                                                                                                         | Los efectos asíncronos se demoran: paso a _Vencida_ y actualización del índice de búsqueda               | Outbox: los eventos se publican cuando vuelve                       |
| Mercado Pago                            | Navegar; comprar por transferencia                                                                                                       | Pagar con Mercado Pago                                                                                  | Timeout y circuit breaker; se ofrece la transferencia               |
| Proveedor de mail                       | Todo                                                                                                                                     | Los mails se demoran                                                                                    | Reintentos y registro de mails fallidos                             |
| Memcached (caché)                           | Todo, más lento                                                                                                                          | —                                                                                                       | Las lecturas van directo a la fuente                                |
| Motor de búsqueda | Navegar por categoría y filtrar sin texto, la ficha y comprar: leen de MongoDB | Búsqueda por texto (`503 BUSQUEDA_NO_DISPONIBLE`) | Circuit breaker: tras 3 fallas seguidas, el `503` sale al instante durante 30 s. Los eventos esperan en la cola de reintentos y se indexan al volver; si el índice se perdió, se reconstruye desde MongoDB (ADR-006) |
| La base de un servicio                  | Los demás servicios                                                                                                                      | Ese servicio                                                                                            | Una base por servicio: la falla no se propaga                       |

## 9. Caché y búsqueda

- **Herramientas existentes, no implementaciones propias:** la caché usa Memcached, con la biblioteca `gomemcache`, y la búsqueda usa Elasticsearch, por su API HTTP/JSON con `net/http` de Go, sin el cliente oficial. No se programa una caché ni un índice desde cero.
- **Caché (implementada):** Memcached delante de las lecturas de la tienda: ficha, listados sin texto y promociones para mostrar. Cada entrada vence a los 30 minutos (`CACHE_VENCIMIENTO`). El stock y el precio para cobrar **no** se leen de la caché (**[ADR-007](adr/ADR-007-cache.md) y [ADR-019](adr/ADR-019-cache-con-memcached.md), D7**).
- **Que la caché no quede mal cargada:** al cambiar un producto o una promoción sube una generación que forma parte de cada clave, y cada entrada vence por tiempo. Con la caché, las consultas a MongoDB de estas lecturas bajan más de un 99 %; ver los resultados en el ADR-007.
- **Búsqueda (implementada):** Elasticsearch con un índice de productos publicados, actualizado por eventos con un outbox dentro de cada producto. Retraso máximo de 10 s, medido hasta 1,9 s, y reconstrucción desde cero sin corte (**[ADR-006](adr/ADR-006-busqueda.md), D6**). La disponibilidad no se indexa: la tienda la consulta a Inventario.

## 10. Observabilidad

El estado de una operación tiene que poder entenderse sin revisar cada componente a mano (**[ADR-011](adr/ADR-011-observabilidad.md), D11**).

**Implementado en los cuatro servicios y el gateway:** logs JSON por stdout con `servicio`, `instancia` y `correlation_id` (el track id, que viaja en cada llamada HTTP y en cada evento); las líneas de INFO o más de los servicios también van a la tabla `app_logs` de `mysql-logs`, y en Grafana el tablero "FAV · Logs" muestra todo lo de un track id: una compra se ve desde los precios en Catálogo hasta el pago, la confirmación en Inventario y los mails (**[ADR-020](adr/ADR-020-logs-y-track-id-modelo-catedra.md)**). También se busca la actividad de un cliente por su email, su id de usuario o el id de una venta, en los últimos 7 días (**[ADR-021](adr/ADR-021-busqueda-de-logs-por-cliente.md)**); log de acceso del gateway, solo en stdout, con la réplica que atendió; métricas Prometheus (`:9090`) con una serie por réplica y 15 días de historial; tablero en Grafana (`:3000`); 14 alertas que Alertmanager avisa por mail, a Mailpit en local. **Falta:** el destino real de las alertas en la nube. Así se cubren los requisitos:

- **Logs estructurados** en todos los servicios y en el gateway, con un identificador de correlación que viaja en cada llamada y en cada evento. Permite seguir una compra de punta a punta. El token nunca se escribe en los logs.
- **Métricas** por servicio: pedidos por endpoint y código de estado (incluidos 4xx y 5xx), latencia, fallas de cada dependencia, mensajes en la DLQ, aciertos de caché y estado de cada réplica.
- **Historial:** las métricas se conservan el tiempo suficiente para responder preguntas sobre el pasado, por ejemplo cuántos errores 404 hubo la semana pasada. Retención de 15 días (ADR-011).
- **Trazas:** el seguimiento de una compra entre servicios es el track id. Los paneles "Flujo del track id" y "Tiempos del flujo" de "FAV · Logs" muestran qué servicios intervinieron, en qué orden y cuánto pasó entre cada paso. Sin spans anidados como los de Jaeger (ADR-020, §6).
- **Tablero** con el estado general del sistema y al menos una alerta.
- **Herramientas:** MySQL con GORM para los logs (ADR-020), Prometheus, Grafana y Alertmanager (ADR-011).

## 11. Pruebas de carga

Se simula un **pico de demanda** como los que describe el cliente (cambio de temporada, diciembre): muchos compradores navegando y buscando a la vez, y compras concurrentes sobre las mismas variantes. Se mide latencia, errores, reparto entre las réplicas de Catálogo y el comportamiento de las reservas. El volumen real es bajo (10 a 20 prendas por semana), así que el escenario de pico es una hipótesis que se documenta como tal (**[ADR-013](adr/ADR-013-capacidad-y-costos.md), D13**). Los guiones de k6 están en `loadtest/`; los resultados, el principal límite y los costos, en el ADR-013.

## 12. Distribución de los componentes

- **Local:** todo se levanta con un solo comando mediante Docker Compose, en cualquier computadora con Docker y sin configuración manual: frontend, gateway, los cuatro servicios (Inventario y Catálogo con dos réplicas), MongoDB, cuatro MySQL (Inventario, Ventas, Usuarios y logs), RabbitMQ, Memcached, Elasticsearch y las herramientas de observabilidad. Los secretos van en un archivo `.env` que no se sube al repositorio, y las claves del token las genera `usuarios-init` en volúmenes de Docker (ADR-015).
- **Balanceo:** **Inventario** y **Catálogo** tienen 2 réplicas cada uno (`deploy.replicas`), detrás de un gateway nginx con round robin y verificación pasiva ([ADR-012](adr/ADR-012-balanceo.md), D12).
- **Estado actual del Compose:** gateway, Inventario ×2 y su MySQL, Catálogo ×2 y su MongoDB (con `catalogo-init`, que prepara la base), Elasticsearch, Memcached, Ventas y su MySQL, RabbitMQ, Mailpit, Usuarios y su MySQL (con `usuarios-init`, que genera las claves del token), simulador de Mercado Pago, mock del gimnasio, `mysql-logs` (con `mysql-logs-init`, que aplica sus migraciones), Prometheus, Alertmanager y Grafana.
- **Nube:** una VM de Azure con el mismo Docker Compose, detrás de Caddy con HTTPS. Desde internet solo se llega a la tienda, el panel, la capacidad publicada y la página de pago simulada (**[ADR-022](adr/ADR-022-despliegue-en-la-nube.md)**, [`desplegar/README.md`](../desplegar/README.md)).

## 13. Estructura del repositorio

```
/
├── README.md
├── SPEC.md
├── docker-compose.yml          # arranque local con un solo comando
├── .env.example                # variables necesarias, sin valores secretos
├── .gitignore                  # incluye .env
├── go.work                     # une los módulos Go para desarrollo local
├── docker-compose.cloud.yml    # cambios para la nube
├── desplegar/                  # despliegue en la VM de Azure (Caddy y scripts)
├── .github/workflows/ci.yml    # tests de Go y del frontend, y prueba de punta a punta con Compose
├── docs/
│   ├── ENUNCIADO.md            # consigna del TP
│   ├── ARCHITECTURE.md
│   ├── POSTMORTEM.md           # ensayo de caídas controladas
│   ├── diagrams/
│   │   ├── contexto.drawio     # fuente editable
│   │   ├── contexto.png        # exportado, se muestra en ARCHITECTURE.md
│   │   ├── contenedores.drawio
│   │   ├── contenedores.png
│   │   ├── estados.drawio      # estados de la venta online, se muestra en SPEC.md
│   │   └── estados.png
│   ├── adr/
│   │   ├── ADR-000-plantilla.md
│   │   └── ADR-001 … ADR-022   # D1 a D13 y las decisiones adicionales
│   └── contracts/
│       ├── README.md
│       ├── catalogo-pedidos-v1.openapi.yaml   # capacidad publicada
│       └── externos/gimnasio/                 # contrato del gimnasio (capacidad consumida)
├── services/
│   ├── catalogo/
│   ├── inventario/
│   ├── ventas/
│   └── usuarios/
├── gateway/                    # nginx: entrada pública, balanceo y límites
├── observabilidad/             # Prometheus, alertas, Grafana, base de logs (mysql-logs/) y sus migraciones (mysql-logs-init/)
├── loadtest/                   # guion de carga (k6)
├── frontend/
└── mocks/                      # contrato publicado, Mercado Pago y gimnasio
    ├── catalogo-pedidos-v1/
    ├── mercadopago-simulador/
    └── gimnasio-consignacion/
```

**Cada servicio** tiene su propio `go.mod`, `Dockerfile` y `README.md`, y se puede construir y desplegar por separado. Su organización interna sigue el estilo del servicio, que se decide en el D2. Estos esquemas están simplificados (cada servicio suma carpetas propias, como `observabilidad` o `busqueda`); el detalle está en el README de cada uno:

```
services/catalogo/              # capas
├── cmd/catalogo/main.go
├── internal/
│   ├── handler/
│   ├── service/
│   └── repository/
├── Dockerfile
├── go.mod
└── README.md

services/ventas/                # hexagonal
├── cmd/ventas/main.go
├── internal/
│   ├── dominio/                # venta, estados y reglas, sin dependencias externas
│   ├── aplicacion/             # casos de uso
│   ├── puertos/                # interfaces que necesita el núcleo
│   └── adaptadores/            # http, mysql, catalogo, inventario, mercadopago, mail, rabbitmq, procesos
├── Dockerfile
├── go.mod
└── README.md

services/inventario/            # hexagonal
├── cmd/inventario/main.go
├── internal/
│   ├── dominio/                # stock, reserva, transferencia y sus reglas
│   ├── aplicacion/             # casos de uso: reservar, confirmar, liberar, transferir, ajustar
│   ├── puertos/                # interfaces que necesita el núcleo
│   └── adaptadores/            # http, mysql, gimnasio, rabbitmq, procesos (vencimiento, reposiciones, outbox)
├── Dockerfile
├── go.mod
└── README.md
```

**Numeración de los ADR:** el número coincide con la decisión de la consigna (ADR-001 = D1, …, ADR-013 = D13). Las decisiones adicionales empiezan en ADR-014. Cuando una decisión se reemplaza, el ADR nuevo toma el número siguiente: ADR-018 (D9), ADR-019 (D7) y ADR-020 (D11).

## 14. Decisiones registradas

| ADR                                                | Decisión                          | Estado                                               |
| -------------------------------------------------- | --------------------------------- | ---------------------------------------------------- |
| [ADR-000](adr/ADR-000-plantilla.md)                | Plantilla                         | —                                                    |
| [ADR-001](adr/ADR-001-limites-de-los-servicios.md) | D1 · Límites de los servicios     | Aceptada · Entrega 1                                 |
| [ADR-002](adr/ADR-002-arquitectura-interna.md)     | D2 · Arquitectura interna         | Aceptada · implementada en los cuatro servicios      |
| [ADR-003](adr/ADR-003-persistencia.md)             | D3 · Persistencia                 | Aceptada · Entrega 1, validada en la Entrega 2       |
| [ADR-004](adr/ADR-004-consistencia-y-concurrencia.md) | D4 · Consistencia y concurrencia | Aceptada · Entrega 2 (pruebas de integración contra MySQL real) |
| [ADR-005](adr/ADR-005-comunicacion.md)             | D5 · Comunicación entre servicios | Aceptada · validada con el sistema completo (05/11/2026) |
| [ADR-006](adr/ADR-006-busqueda.md)                 | D6 · Búsqueda                     | Aceptada e implementada                              |
| [ADR-007](adr/ADR-007-cache.md)                    | D7 · Caché                        | Reemplazada en el motor por ADR-019                  |
| [ADR-008](adr/ADR-008-contrato-propio.md) | D8 · Contrato propio | Aceptada · Entrega 2 |
| [ADR-009](adr/ADR-009-consumo-del-gimnasio.md)     | D9 · Consumo del gimnasio         | Reemplazada por ADR-018                              |
| [ADR-010](adr/ADR-010-resiliencia.md)              | D10 · Resiliencia                 | Aceptada · Entrega 2                                 |
| [ADR-011](adr/ADR-011-observabilidad.md)           | D11 · Observabilidad              | Aceptada en métricas, tablero y alertas; trazas y logs reemplazados por ADR-020 |
| [ADR-012](adr/ADR-012-balanceo.md)        | D12 · Balanceo de carga           | Aceptada · Entrega 2, validada el 04/11/2026         |
| [ADR-013](adr/ADR-013-capacidad-y-costos.md)       | D13 · Capacidad y costos          | Aceptada con mediciones                              |
| [ADR-014](adr/ADR-014-pagos-mails-y-orden-de-la-compra.md) | Adicional · Simulador de pagos, mails y orden de la compra | Aceptada |
| [ADR-015](adr/ADR-015-claves-del-token-y-cuenta-de-administrador.md) | Adicional · Claves del token, administrador y contraseñas | Aceptada |
| [ADR-016](adr/ADR-016-validacion-del-token-en-el-gateway.md) | Adicional · Validación del token en el gateway | Aceptada |
| [ADR-017](adr/ADR-017-frontend.md)                 | Adicional · Frontend              | Aceptada                                             |
| [ADR-018](adr/ADR-018-consumo-del-gimnasio-contrato-real.md) | D9 · Consumo del gimnasio, contrato real | Aceptada · Presentación grupal |
| [ADR-019](adr/ADR-019-cache-con-memcached.md)      | D7 · Caché con Memcached          | Aceptada; vencimiento de 30 min configurable (09/12) |
| [ADR-020](adr/ADR-020-logs-y-track-id-modelo-catedra.md) | D11 · Logs en MySQL y track id | Aceptada · implementada en local y en la nube |
| [ADR-021](adr/ADR-021-busqueda-de-logs-por-cliente.md) | D11 · Búsqueda de logs por cliente (amplía ADR-020) | Aceptada · validada en local |
| [ADR-022](adr/ADR-022-despliegue-en-la-nube.md) | Adicional · Despliegue en la nube | Aceptada · desplegada |

### Tecnologías respecto de las usadas en clase

La consigna establece qué condiciones cumplir y no cómo: "las decisiones de diseño, arquitectura y tecnología serán responsabilidad de cada grupo". Esta tabla resume en qué se parece y en qué se aparta FAV de lo usado en clase, y por qué.

| En clase | En FAV | Por qué | Dónde |
|---|---|---|---|
| Capas con repositorios, interfaces y mocks | Igual en Catálogo y Usuarios; **hexagonal** en Inventario y Ventas | La consigna pide dos estilos. Hexagonal protege las reglas de stock y aísla al gimnasio | ADR-002 |
| Go | Igual | Los procesos en segundo plano (vencer reservas, enviar reposiciones, publicar eventos) son gorrutinas en el mismo servicio. Compila a un solo binario | — |
| MySQL | Igual | Reservar toca varias variantes a la vez: necesita transacciones, bloqueo de filas y restricciones únicas | ADR-003 |
| MongoDB | Igual en Catálogo | Un producto con sus variantes y atributos variables se lee y se escribe como un solo documento. Escribir un documento es atómico: el outbox de búsqueda no necesita transacciones | ADR-003, ADR-006 |
| RabbitMQ | Igual | Con este volumen, resuelve colas, reintentos y DLQ. Kafka no justifica su costo de operación | ADR-005 |
| NGINX | Igual | Un solo componente hace de gateway y balanceador, y descubre réplicas por el DNS de Docker. Traefik o HAProxy suman una pieza más | ADR-012 |
| Docker Compose | Igual | La consigna pide un arranque único y automatizado, sin configuración manual. Kubernetes es un bonus opcional y sumaría operación sin una necesidad en este volumen | RNF-07 |
| `go test` | Igual | Viene con el lenguaje. Los tests de integración corren contra la dependencia real cuando se define su variable de entorno, y se saltean si no | — |
| Prometheus | Igual | Va a buscar las métricas de cada réplica, lo que muestra el reparto del balanceo. Guarda historial para consultar el pasado | ADR-011 |
| Grafana | Igual | Muestra el estado general en una pantalla, y el tablero se versiona como JSON | ADR-011 |
| Track id | Igual: es el `X-Correlation-Id` (también se acepta `X-Track-ID`) | Permite seguir un pedido entre servicios y eventos. La venta lo guarda, así el pago y los mails quedan con el de la compra | ADR-005, ADR-020 |
| ccache o Memcached | **Memcached** | ccache vive en cada réplica: responderían distinto y la invalidación no llegaría a todas | ADR-019 |
| Go con Gin | Go con **`net/http`** | El router estándar ya cubre lo necesario, sin una dependencia más | ADR-002 |
| MySQL con GORM | MySQL con **`database/sql`** en las bases de negocio; **GORM** para los logs | Las garantías de stock dependen de consultas exactas, y así se ve y se prueba lo que se ejecuta. Los logs son solo inserciones por tandas | ADR-003, ADR-020 |
| Apache Solr | **Elasticsearch** | Resuelve de forma más directa los errores de tipeo: con una opción de la consulta, mientras que Solr necesitó código en el cliente y un campo extra (sin eso, 0 resultados con "remra"). Se compararon en 16 casos: los dos cumplen, y Solr usó menos memoria | ADR-006 |
| Logs en MySQL | Igual, en una base propia (`mysql-logs`), y además por stdout | Se escriben por tandas y sin esperar: con la base caída, las compras siguen y las líneas quedan en stdout | ADR-020 |

**Agregados que pide la consigna:** circuit breaker (2.9), prueba de carga con k6 (2.11), test de contrato con `kin-openapi` (punto 4) y alerta con Alertmanager (defensa). El frontend, con React y Vite, se justifica en ADR-017.

## 15. Pendientes de arquitectura

| Tema                                                                                          | Dónde se resuelve                         |
| --------------------------------------------------------------------------------------------- | ----------------------------------------- |
| Gimnasio: confirmar la versión vigente de su contrato, registrar qué respuesta da ante su caída o una clave inválida, y cómo se corrige una reposición `REQUIERE_REVISION` | D9 (ADR-018) |
| Dónde se alojan los archivos de las fotos (Catálogo guarda solo la URL)                       | D3                                        |
| Respaldo de las bases en la nube | D3 (ADR-003) |
| Limpieza de las claves de idempotencia y del outbox ya publicado | D4 (ADR-004) |
| Gateway redundante en el despliegue con URL pública | D12 (ADR-012) |
| Destino real de las alertas en la nube (hoy van a Mailpit) | D11 (ADR-011) |
| Retención de `app_logs` | D11 (ADR-020) |
| Con el cliente: cómo se resuelve una venta *A verificar* y los datos reales para transferir (hoy, provisorios) | SPEC §12 |

## 16. Limitaciones conocidas y deuda técnica

Lo que sabemos que no está o no funciona del todo. Se declara para la presentación.

| Tema | Situación | Dónde |
| ---- | --------- | ----- |
| Servicios implementados | Los cuatro servicios, el gateway y el frontend están implementados. La política de cambios está publicada, sin el texto ni los contactos del cliente (ADR-017). `VarianteCreada` no está implementado: Inventario registra una variante con su primer ingreso (ADR-005) | ADR-017 |
| Gateway único | Punto único de falla | ADR-012 |
| Email sin verificar | Se valida el formato, no que la casilla exista ni que sea de quien se registra: haría falta un mail de confirmación | SPEC HU-18 |
| Encabezados de identidad | Los servicios confían en `X-User-*`, así que sus puertos no pueden quedar abiertos. Resuelto en la nube: el compose no los publica y `desplegar/verificar.sh` lo comprueba | ADR-016 |
| Integración con el gimnasio | Conectada en la nube: consulta de stock y reposición confirmada, probadas con el gimnasio. Sin registrar qué respuesta da FAV ante su caída o una clave inválida; el `409` y los reintentos se probaron solo con el mock. Una reposición `REQUIERE_REVISION` no se puede resolver desde el sistema | ADR-018 |
| Mercado Pago simulado | El adaptador no se probó contra la API real; los mails van a Mailpit. Un aviso de pago que no llega a Ventas se reintenta unos 9 minutos (simulador); no hay conciliación, así que pasado ese tiempo la venta vence aunque el pago esté aprobado | ADR-014 |
| Observabilidad | Alertas probadas solo en local, con aviso a Mailpit; una falla puede avisar varias veces. Sin tiempos por llamada: el tablero muestra cuánto pasó entre las líneas de un track id, no cuánto tardó cada llamada dentro de un pedido. El gateway no escribe en `app_logs` (su log queda en stdout), y el `429` de su límite de pedidos no tiene métrica ni alerta: se ve solo en ese log (`docker compose logs gateway`). Bajo una carga mayor a la que se aguanta, o con `mysql-logs` caído, se descartan líneas de la tabla (quedan en stdout y se cuentan en `logs_descartados_total`). `app_logs` crece sin límite: la retención está pendiente, y desde ADR-021 guarda emails | ADR-011, ADR-020 |
| Búsqueda | Sin carga real: el retraso se midió con un administrador. Buscar pendientes recorre la colección | ADR-006 |
| Caché | Medida en una sola máquina y con 19 productos: la latencia con la base sin límite no fue concluyente. Cualquier cambio vacía toda la caché | ADR-007, ADR-019 |
| Capacidad y costos | Medida en una notebook, no en la VM: el objetivo se cumple hasta 800 pedidos/s. Se midió con la observabilidad anterior a ADR-020; con la actual solo se repitió la corrida de 600 pedidos/s. La VM es una B2as v2 (ADR-013) | ADR-013 |
| Núcleo de Inventario | Etiquetas `json` en `dominio`. Los tests de `aplicacion` usan dobles de los puertos: la atomicidad de la reserva se prueba contra MySQL real, en el adaptador | ADR-002 |
| Resiliencia comprobada | Ensayo en local de 3 caídas de dependencias de Inventario, en [`POSTMORTEM.md`](POSTMORTEM.md). Falta ensayar con registro la caída del gimnasio real y probar la compra desde la tienda durante una caída | ADR-010 |
