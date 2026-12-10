# Inventario

Cuántas unidades hay y dónde: stock por variante y canal (online y físico), reservas con vencimiento, transferencias, ingresos y consignación en el gimnasio.

> Estado: **funcionando**. Aplica el contrato real del gimnasio ([ADR-018](../../docs/adr/ADR-018-consumo-del-gimnasio-contrato-real.md)), pero en local usa un mock ([`mocks/`](../../mocks)): falta la URL pública y la clave.

| | |
|---|---|
| **Base de datos** | MySQL ([ADR-003](../../docs/adr/ADR-003-persistencia.md)). Esquema en [`internal/adaptadores/mysql/sql`](internal/adaptadores/mysql/sql), se aplica al arrancar |
| **Estilo interno** | Hexagonal: `dominio` → `aplicacion` → `puertos` ← `adaptadores` (http, mysql, gimnasio, rabbitmq, procesos) |
| **Réplicas** | Dos, detrás del gateway (nginx, round robin) |
| **Operaciones críticas** | Reserva de stock online y transferencia entre stocks: sin sobreventa, sin duplicados, sin stock online negativo |

## Cómo levantarlo

Desde la raíz del repositorio:

```bash
docker compose up --build
```

Levanta Inventario (2 réplicas) y su MySQL con stock de ejemplo, junto con el resto del sistema.

## Probarlo

Por el gateway (`http://localhost:8080`). Las rutas del panel van con el prefijo `/inventario` y el token del administrador:

```bash
# Token de administrador (valores por defecto de Docker Compose). Vence en 1 hora.
TOKEN=$(curl -s localhost:8080/usuarios/v1/sesiones -H "Content-Type: application/json" \
  -d '{"email":"admin@fav.example","contrasena":"cambiar-admin-local"}' | sed 's/.*"token":"\([^"]*\)".*/\1/')
A="Authorization: Bearer $TOKEN"

# Stock de varias variantes
curl "localhost:8080/inventario/v1/stock?variantes=var-remera-basica-blanca-m,var-jean-mom-celeste-38" -H "$A"

# Transferir 2 unidades del físico al online
curl localhost:8080/inventario/v1/transferencias -H "$A" -H "Idempotency-Key: transf-0001" \
  -d '{"varianteId":"var-remera-basica-blanca-m","origen":"FISICO","cantidad":2}'

# Reponer al gimnasio (descuenta el físico; el envío sigue en segundo plano)
curl localhost:8080/inventario/v1/reposiciones -H "$A" -H "Idempotency-Key: repo-0001" \
  -d '{"varianteId":"var-remera-basica-negra-l","cantidad":1}'

# Stock de FAV en el gimnasio
curl localhost:8080/inventario/v1/consignacion -H "$A"
```

Flujo de punta a punta de la capacidad publicada (Ventas reserva en Inventario):

```bash
curl localhost:8080/v1/pedidos -H "X-API-Key: clave-grupo-proveedores" -H "Idempotency-Key: pedido-0001" \
  -H "Content-Type: application/json" \
  -d '{"items":[{"varianteId":"var-remera-basica-blanca-m","cantidad":3}]}'
```

## API

| Método y ruta | Quién la usa | Qué hace |
|---|---|---|
| `POST /v1/reservas` | Ventas | Aparta stock online, todo o nada. `Idempotency-Key` obligatoria. Cuerpo: `referencia`, `vigenciaMinutos` (de 1 a 4320, es decir, hasta 72 h; Ventas usa 20 o 2880), `items` |
| `GET /v1/reservas/{id}` | Ventas | Estado de la reserva |
| `POST /v1/reservas/{id}/confirmar` | Ventas | Descuenta definitivamente, solo si no venció (`409 RESERVA_VENCIDA`) |
| `POST /v1/reservas/{id}/liberar` | Ventas | Devuelve las unidades (cancelación o pago rechazado) |
| `GET /v1/stock?variantes=a,b` | Panel | Stock online, físico, reservado y disponible por variante |
| `GET /v1/stock/a-corregir` | Panel | Variantes con stock físico negativo, primero las más negativas (HU-09.2, RN-25). Hasta 500; `hayMas` avisa si hay más. Producto, talle y color los agrega el panel con Catálogo (ADR-001) |
| `GET /v1/disponibilidad?variantes=a,b` | Tienda (pública) | Hasta 200 ids. `disponible` por variante: unidades online menos reservadas (HU-01.5). No informa el físico. Una variante sin fila de stock figura con 0 |
| `POST /v1/ingresos` | Panel | Suma unidades a un canal; da de alta la variante si no existe |
| `POST /v1/transferencias` | Panel | Mueve unidades entre canales en una transacción |
| `POST /v1/ajustes` | Panel | Suma o resta unidades de un canal con un motivo: `PERDIDA`, `FALLA` o `CORRECCION_CONTEO`, más una nota opcional (HU-08). `Idempotency-Key` obligatoria. Al restar, el online no baja de lo reservado y el físico no queda negativo (`409 STOCK_INSUFICIENTE`) |
| `POST /v1/descuentos-fisicos` | Ventas | Baja el físico por una venta del local; puede quedar negativo (RN-25). `Idempotency-Key` obligatoria. Cuerpo: `referencia`, `items` |
| `POST /v1/reposiciones` | Panel | Envía prendas al gimnasio (`202`) |
| `GET /v1/reposiciones` | Panel | Las últimas 100, con su estado: `PENDIENTE_CONFIRMACION`, `CONFIRMADA`, `RECHAZADA`, `REQUIERE_REVISION` o `BLOQUEADA_CONFIGURACION` |
| `GET /v1/consignacion` | Panel | Stock de FAV en el gimnasio (`503 GIMNASIO_NO_DISPONIBLE` si no responde) |
| `GET /healthz`, `/readyz`, `/metrics` | Gateway, Prometheus | Vida, disponibilidad (con la base) y métricas |

Los errores siguen RFC 9457 (`application/problem+json`) con un `codigo` estable: `PEDIDO_INVALIDO`, `STOCK_INSUFICIENTE` (con `faltantes`), `VARIANTE_INEXISTENTE`, `CLAVE_IDEMPOTENCIA_REUTILIZADA`, `RESERVA_NO_ENCONTRADA`, `RESERVA_VENCIDA`, `RESERVA_CONFIRMADA`, `RESERVA_LIBERADA`, `GIMNASIO_NO_DISPONIBLE`, `NO_DISPONIBLE`, `ERROR_INTERNO`.

## Cómo cumple las garantías

- **Sin sobreventa:** `UPDATE stock SET reservado = reservado + n WHERE online - reservado >= n`, dentro de una transacción. Los ítems se procesan ordenados por variante para que dos reservas no se bloqueen en cruz.
- **Sin duplicados:** la clave de idempotencia tiene restricción única (`reservas`, `operaciones`, `reposiciones`). Un reintento devuelve el resultado anterior; la misma clave con otro pedido responde `409`.
- **Pago contra vencimiento:** confirmar y vencer bloquean la fila de la reserva (`FOR UPDATE`); gana una sola.
- **Procesos en dos réplicas:** el vencimiento bloquea cada reserva; las reposiciones se toman con `FOR UPDATE SKIP LOCKED`.
- **Gimnasio caído:** timeout de 3 s y circuit breaker (se abre tras 5 fallas seguidas y prueba de nuevo a los 30 s). Las reposiciones se reintentan con espera creciente (5 s a 5 min).
- **Evento `ReservaVencida`:** se guarda en la tabla `outbox` en la misma transacción y un proceso lo publica en el exchange `inventario.eventos`. Con RabbitMQ caído, espera en el outbox. Si ningún consumidor declaró su cola, queda en `inventario.eventos.sin-destino`.

## Observabilidad

- **Logs** JSON en stdout con `servicio`, `instancia` y `correlation_id` (el track id). Los de INFO o más también van a `app_logs` de `mysql-logs` y se ven en Grafana, tablero "FAV · Logs" ([ADR-020](../../docs/adr/ADR-020-logs-y-track-id-modelo-catedra.md)).
- **Track id:** viaja en las llamadas al gimnasio y en el evento `ReservaVencida`.
- **Métricas** Prometheus (`http://localhost:9090`): `http_pedidos_total`, `http_duracion_segundos`, `dependencia_llamadas_total`, `circuit_breaker_estado`, `proceso_elementos_total`, `reposiciones_por_estado`, `reposicion_pendiente_antiguedad_segundos` (ADR-018) y `logs_descartados_total` (ADR-020).

## Tests

```bash
go test ./services/inventario/...                       # dominio y casos de uso (aplicacion, con dobles de los puertos)
docker compose up -d mysql-inventario                   # integración y concurrencia contra MySQL
INVENTARIO_TEST_DSN="root:cambiar@tcp(localhost:3307)/inventario_test?parseTime=true&loc=UTC&multiStatements=true" \
  go test ./services/inventario/...
```

## Configuración

| Variable | Por defecto | |
|---|---|---|
| `INVENTARIO_DB_HOST`, `_NAME`, `_USER`, `_PASSWORD` | `mysql-inventario:3306`, `inventario` | Conexión a MySQL |
| `INVENTARIO_DB_MAX_CONEXIONES` | `20` | Tope del pool de conexiones a MySQL (bulkhead, ADR-010) |
| `INVENTARIO_DATOS_EJEMPLO` | `false` (`true` en Compose) | Carga stock de las variantes del contrato |
| `GIMNASIO_BASE_URL`, `GIMNASIO_API_KEY`, `GIMNASIO_PROVEEDOR_ID`, `GIMNASIO_TIMEOUT_MS` | mock, —, `fav`, `3000` | Capacidad consumida |
| `VENCIMIENTO_CADA_MS`, `REPOSICIONES_CADA_MS`, `PUBLICADOR_CADA_MS` | `10000`, `5000`, `1000` | Frecuencia de los procesos |
| `RABBITMQ_URL` | — | Sin valor, los eventos quedan en el outbox |
| `LOGS_MYSQL_ACTIVO`, `LOGS_MYSQL_HOST`, `_DB`, `_USUARIO`, `_PASSWORD` | `true`, `mysql-logs:3306`, `logs`, `logs_escritor` | Logs en `app_logs`. Con `false`, solo stdout |
| `LOG_LEVEL` | `info` | `debug` para más detalle |

## Más información

[Arquitectura §4 y §7](../../docs/ARCHITECTURE.md) · [ADR-001](../../docs/adr/ADR-001-limites-de-los-servicios.md) · [ADR-003](../../docs/adr/ADR-003-persistencia.md) · [ADR-005](../../docs/adr/ADR-005-comunicacion.md) · [ADR-002](../../docs/adr/ADR-002-arquitectura-interna.md) · [ADR-004](../../docs/adr/ADR-004-consistencia-y-concurrencia.md) · [ADR-018](../../docs/adr/ADR-018-consumo-del-gimnasio-contrato-real.md) · [ADR-010](../../docs/adr/ADR-010-resiliencia.md) · [ADR-011](../../docs/adr/ADR-011-observabilidad.md) · [ADR-012](../../docs/adr/ADR-012-balanceo.md)
