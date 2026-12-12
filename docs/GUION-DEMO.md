# Guion de la demo

Pasos para mostrar cada parte en local, con el resultado esperado. Todo desde la raíz del repo, con el sistema levantado (`docker compose up -d`).

## Recorrido de la defensa (30 min)

Una caída por vez, y recuperada antes de la siguiente: si se mezclan, las alertas y los gráficos no dejan ver qué causó qué. Todo en PowerShell. El detalle y las explicaciones de cada bloque están en las secciones de más abajo.

### Preparación (10 min antes)

1. Pestañas: tienda `:8080`, panel `:8080/panel`, Grafana `:3000` (**FAV · Estado general**), Prometheus `:9090/alerts` y `:9090/targets`, Mailpit `:8025`, RabbitMQ `:15672`.
2. Mongo Compass: `mongodb://catalogo:<MONGO_INITDB_ROOT_PASSWORD del .env>@127.0.0.1:27017/?authSource=admin`, base `catalogo`, colección `productos`.
3. Caché de 1 minuto (antes de la demo: recrear Catálogo puede dar un 503 suelto):

   ```powershell
   $env:CACHE_VENCIMIENTO = "1m"
   docker compose up -d catalogo
   Remove-Item Env:CACHE_VENCIMIENTO
   docker compose restart memcached
   docker compose logs catalogo | Select-String "caché activada"   # debe decir "vencimiento":"1m0s"
   ```

4. Tráfico constante, en otra terminal (se corta con Ctrl+C). Empezar un minuto antes:

   ```powershell
   while ($true) { curl.exe -s -o NUL -w '%{http_code} ' "http://localhost:8080/inventario/v1/disponibilidad?variantes=var-remera-basica-blanca-m"; Start-Sleep -Milliseconds 250 }
   ```

### Bloque 1 · Una réplica caída (5 min)

**Se ve a la vez:** balanceo, la tienda sigue en `200`, alerta y mail.

1. En Grafana, **Pedidos por réplica**: las dos líneas de Inventario van parejas.
2. Decir la hipótesis: "si cae una réplica, la otra atiende todo y llega un aviso".
3. `docker stop fav-del-universo-inventario-2` (no `docker compose stop inventario`: apaga las dos).
4. La terminal del tráfico sigue en `200`. En Prometheus `/targets` la réplica aparece `DOWN`; en `/alerts`, `ReplicaCaidaInventario` pasa a *Pending* y a *Firing* (~57 s). En Grafana, **Réplicas respondiendo** baja de 6 a 5. Llega el mail a Mailpit.
5. `docker start fav-del-universo-inventario-2`: la alerta se resuelve y llega su mail.

### Bloque 2 · Caché y cambio directo en Mongo (5 min)

**Se ve a la vez:** caché eventual, la tienda sin Memcached y la alerta.

1. Refrescar la tienda, para que el listado quede en la caché.
2. En Compass, cambiar el `nombre` de `prod-remera-basica`. Refrescar la tienda: sigue el nombre viejo (a los ~66 s aparece el nuevo).
3. Mostrar que desde el panel sí es inmediato: editar un nombre y refrescar.
4. `docker compose stop memcached`: la tienda sigue andando. En Grafana desaparecen los aciertos (**Tasa de aciertos** cae a 0) y a los ~70 s salta `CacheNoDisponible` con su mail.
5. `docker compose start memcached`.
6. Devolver el nombre original en Compass.

**Sin ensayar:** que con Memcached caído el nombre cambiado en Compass aparezca al instante (todo se lee de MongoDB). Probarlo antes.

### Bloque 3 · RabbitMQ caído (5 min)

**Se ve a la vez:** el outbox, la alerta y la cola de fallidos.

1. `docker compose stop rabbitmq`.
2. En el panel, renombrar "Jean oxford" a "Jean nebulosa": se guarda igual.
3. Buscar `nebulosa` en la tienda: no aparece. Al minuto salta `RabbitMQCaido`.
4. `docker compose start rabbitmq`: en ~12 s la búsqueda lo encuentra sola. Devolver el nombre "Jean oxford".
5. Cola de fallidos: en el panel de RabbitMQ, **Exchanges** → `catalogo.eventos` → **Publish message**, routing key `ProductoCambiado`, payload `esto no es un evento`. A los segundos `catalogo.indexador.dlq` pasa a 1 y salta `MensajesEnColaDeFallidos`. Vaciarla con **Purge Messages**.

### Bloque 4 · Un servicio completo caído (3 min)

`docker compose stop usuarios`: la tienda sigue; se puede navegar, buscar y comprar como invitado. No se puede iniciar sesión ni registrarse. Las sesiones ya abiertas siguen (el gateway valida el token sin consultar a Usuarios, ADR-001). Después, `docker compose start usuarios`.

**Sin ensayar** con el navegador. Con Ventas o Inventario caídos no se mantiene todo: Ventas caído impide comprar y ver "Mis compras"; Inventario caído impide comprar y el carrito avisa "Ahora no podemos consultar si hay stock". Probar la tienda en cada caso antes de mostrarlo.

### Bloque 5 · Seguir una compra por track id (3 min)

En Grafana, **FAV · Logs**: buscar el email de una compra hecha durante los bloques anteriores y tocar el track id. Detalle en [Logs](#logs-seguir-una-compra-y-un-error-adr-020-y-adr-021).

### Más para mostrar, si hay tiempo

[Elasticsearch caído con circuit breaker](#2-elasticsearch-caído-el-evento-espera), [gimnasio caído](#3-fav-le-repone-al-gimnasio), [base de Inventario caída](#2-un-error-la-base-de-inventario-caída), [pago que llega tarde](#pago-que-llega-tarde-rn-14), [API para otros grupos](#capacidades-compartidas-entre-grupos-adr-008-y-adr-018).

Si preguntan teoría: [Preguntas de teoría](#preguntas-de-teoría).

### Al terminar

- Todo levantado: `docker compose ps`, y esperar `healthy` antes de repetir.
- No dejar `mysql-ventas` caída cuando venza una reserva (P9: el mensaje va a la cola de fallidos y la venta queda *Pendiente de pago*).
- Cuidado en la demo: no recrear Catálogo, no pegar textos largos en el buscador, y el `429` del gateway se ve en su log, no en Grafana.
- Si se cambió el `.env`, sacar `CACHE_VENCIMIENTO` y correr `docker compose up -d catalogo`.

## Caché (ADR-007 y ADR-019)

**Qué se muestra:** lo editado en el panel se ve enseguida; lo cambiado directo en MongoDB, recién cuando vence la entrada; y la tienda sigue andando sin Memcached.

### Qué se cachea

Solo las lecturas de la tienda, que son muchas y cambian poco:

| Se cachea | No se cachea | Por qué no |
| --- | --- | --- |
| La ficha de un producto publicado | El stock | Cambia con cada reserva: un dato viejo vendería de más |
| Los listados y filtros, sin texto de búsqueda | El precio con el que se cobra | Se lee siempre de MongoDB |
| Las promociones, para mostrarlas | La búsqueda por texto | La resuelve Elasticsearch |
| | El panel y los productos no publicados | Tienen que verse al instante |

Cada entrada vence a los 30 minutos y, si cambia un producto o una promoción, deja de usarse enseguida.

### Antes de empezar

- Para no esperar 30 minutos, bajar el vencimiento a 1 minuto. Hacerlo **antes** de la demo, porque recrear Catálogo puede dar un 503 suelto:
  - en Git Bash: `CACHE_VENCIMIENTO=1m docker compose up -d catalogo`
  - o agregar `CACHE_VENCIMIENTO=1m` al `.env` y correr `docker compose up -d catalogo`
- Vaciar la caché: `docker compose restart memcached`. Cambiar el vencimiento no afecta a lo que ya estaba guardado, que seguiría con 30 minutos.
- Comprobar en el log que tomó el valor: `docker compose logs catalogo | grep "caché activada"` → `"vencimiento":"1m0s"`.
- Abrir Grafana, tablero **FAV · Estado general**: paneles **Lecturas de la caché por resultado**, **Tasa de aciertos** y **Alertas activas**.

### 1. Edición en el panel: se ve enseguida

1. Abrir la tienda (http://localhost:8080) y la ficha de la Remera básica.
2. En el panel (http://localhost:8080/panel), cambiarle el nombre.
3. Refrescar la tienda: el nombre nuevo aparece al instante.

**Por qué:** al escribir en MongoDB, Catálogo sube la generación, que forma parte de cada clave. Las claves viejas dejan de leerse.

### 2. Cambio directo en MongoDB: se ve al vencer

1. Refrescar la tienda, para que el listado quede guardado en la caché.
2. Cambiar el nombre directo en la base, sin pasar por Catálogo:

   ```bash
   docker compose exec -T mongo-catalogo sh -c 'mongosh --quiet -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin catalogo --eval "db.productos.updateOne({_id:\"prod-remera-basica\"},{\$set:{nombre:\"Remera básica (editada en Mongo)\"}})"'
   ```

3. Refrescar la tienda: sigue el nombre viejo, porque nadie subió la generación.
4. Después de 1 a 1,2 minutos aparece el nombre nuevo (medido: 66 s).
5. Devolver el nombre original con el mismo comando y `nombre:\"Remera básica\"`.

**Por qué:** la caché solo se entera de lo que pasa por Catálogo. Lo demás espera al vencimiento, que con el valor por defecto es de 30 a 36 minutos. Para forzarlo: editar algo en el panel o `docker compose restart memcached`.

### 3. Memcached caído: la tienda sigue

1. `docker compose stop memcached`
2. Navegar la tienda: responde igual, un poco más lenta, porque todo se lee de MongoDB.
3. En Grafana, en **Lecturas de la caché por resultado**, desaparecen los aciertos y aparecen `omitida` y `error`. **Tasa de aciertos** cae a 0.
4. Al minuto, más o menos, **Alertas activas** marca `CacheNoDisponible` y llega el mail a Mailpit (http://localhost:8025).
5. `docker compose start memcached`: vuelven los aciertos; en poco más de un minuto la alerta se resuelve y llega su mail.

### Al terminar

Si se usó el `.env`, sacar `CACHE_VENCIMIENTO=1m` y correr `docker compose up -d catalogo`. En Git Bash alcanza con `docker compose up -d catalogo`, sin la variable.

## Mensajería con RabbitMQ (ADR-005 y ADR-006)

**Qué se muestra:** lo que pasa sin que nadie lo pida viaja como evento; si RabbitMQ o el consumidor se caen, el evento espera y llega después; lo que no se puede procesar queda en una cola de fallidos y avisa.

### Versión corta (2 minutos)

**La idea:** "RabbitMQ es un buzón entre procesos. Cuando algo cambia, el servicio deja un mensaje y sigue; otro lo lee cuando puede. Si algo está caído, el mensaje espera y no se pierde."

1. `docker compose stop rabbitmq`
2. En el panel, renombrar "Jean oxford" a "Jean nebulosa": se guarda igual.
3. Buscar `nebulosa` en la tienda: no aparece, porque el aviso al buscador no pudo viajar.
4. `docker compose start rabbitmq`
5. Buscar otra vez: aparece sola (medido: 12 s). Nadie la volvió a guardar.
6. Devolverle el nombre "Jean oxford".

Si preguntan por los mensajes fallidos, hacer el punto 4 de abajo (medido: el mensaje aparece en la cola a los 8 s y la alerta salta a los 26 s).

### Qué se encola

Solo dos eventos. Los dos se guardan primero en la base del servicio que los produce (outbox) y un proceso los publica después, así no se pierden si RabbitMQ está caído.

| Evento | Cuándo | Lo publica | Lo consume | Efecto |
| --- | --- | --- | --- | --- |
| `ReservaVencida` | Una compra no se paga a tiempo: 20 min con Mercado Pago, 48 h con transferencia | Inventario (tabla `outbox`) | Ventas, cola `ventas.reserva-vencida` | La venta pasa a *Vencida* |
| `ProductoCambiado` | Alta, edición, variante nueva, publicar o despublicar un producto | Catálogo (campo `version` del producto) | El indexador de Catálogo, cola `catalogo.indexador` | Actualiza Elasticsearch, la búsqueda de la tienda |

No van por RabbitMQ, aunque también se reintentan: los pedidos de Ventas a Inventario (confirmar, liberar, descontar el físico) y los mails. Ventas los guarda como tareas en su propia base y un proceso los ejecuta.

**Cómo se recorre un evento:** outbox → exchange (`inventario.eventos` o `catalogo.eventos`) → cola del consumidor. Si el consumidor falla, el mensaje va a `.reintento`, espera 5 s y vuelve; a los 3 reintentos, o si no se puede leer, va a `.dlq`. Con Elasticsearch caído el indexador reintenta sin límite, porque el evento es válido. Un evento repetido no hace daño: Ventas anota los ids procesados y el indexador lee el estado actual del producto. El evento lleva el track id del pedido que lo originó.

### Antes de empezar

- Panel de RabbitMQ: http://localhost:15672, usuario y contraseña `RABBITMQ_DEFAULT_USER` y `RABBITMQ_DEFAULT_PASS` del `.env`. Pestaña **Queues**: 7 colas; `catalogo.indexador` con 2 consumidores (una por réplica) y `ventas.reserva-vencida` con 1.
- Grafana, **FAV · Estado general**, fila **Mensajería**: **Mensajes en cada cola**, **Mensajes en colas de fallidos** y **Eventos consumidos en Ventas**. Mailpit: http://localhost:8025.

### 1. Editar un producto: llega a la búsqueda

1. En el panel, cambiarle el nombre a una prenda (por ejemplo, "Remera nebulosa").
2. Buscar `nebulosa` en la tienda: aparece en un segundo.
3. En **FAV · Logs**, con el track id del cambio: el `PUT` en el gateway y, en Catálogo, `índice actualizado`.

### 2. Elasticsearch caído: el evento espera

1. `docker compose stop elasticsearch`
2. Editar otra vez el nombre en el panel: se guarda igual. Buscar en la tienda muestra "La búsqueda no está disponible en este momento" (la API responde `503`); recorrer por categoría sigue andando.
3. `docker compose logs catalogo | grep "no se pudo indexar"`: un reintento cada 5 s.
   - **Circuit breaker:** buscar varias veces seguidas. Las 3 primeras de cada réplica (6 en total) tardan 2 s; desde ahí, el aviso sale al instante. En Prometheus (http://localhost:9090), `circuit_breaker_estado{dependencia="elasticsearch"}` vale 2 (abierto).
4. `docker compose start elasticsearch`: cuando termina de arrancar (puede tardar un minuto), la búsqueda encuentra el nombre nuevo. Durante hasta 30 s puede alternar entre resultados y el aviso: cada réplica prueba por su cuenta cada 30 s.

### 3. RabbitMQ caído: la reserva vence igual y la venta se entera después

1. En la tienda, comprar con Mercado Pago y **no pagar**: la venta queda *Pendiente de pago*.
2. `docker compose stop rabbitmq`. Al minuto, más o menos, salta `RabbitMQCaido` y llega su mail.
3. Adelantar el vencimiento, para no esperar 20 minutos (en Git Bash):

   ```bash
   docker compose exec -T mysql-inventario sh -c 'mysql -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" "$MYSQL_DATABASE" -e "UPDATE reservas SET vence_en = UTC_TIMESTAMP() WHERE estado = '"'"'ACTIVA'"'"' ORDER BY creada_en DESC LIMIT 1"'
   ```

4. A los 10 s Inventario vence la reserva y devuelve el stock, pero el evento no sale: `docker compose logs inventario | grep "queda en el outbox"`. La venta sigue *Pendiente de pago*.
5. `docker compose start rabbitmq`: el evento se publica y la venta pasa a *Vencida* (medido: 35 s, casi todo el arranque de RabbitMQ). La alerta se resuelve.

### 4. Mensaje que no se puede procesar: cola de fallidos

1. En el panel de RabbitMQ, **Exchanges** → `catalogo.eventos` → **Publish message**: routing key `ProductoCambiado`, delivery mode *Persistent*, payload `esto no es un evento`.
2. En **Queues**, `catalogo.indexador.dlq` pasa a 1 (el contador tarda unos segundos). En el log de Catálogo: `mensaje no procesable: va a la cola de fallidos`.
3. Salta `MensajesEnColaDeFallidos` y llega su mail.
4. Ver el mensaje en la cola (**Get messages**) y vaciarla (**Purge Messages**): la alerta se resuelve.

### 5. Los mensajes sobreviven a recrear RabbitMQ

Las colas son durables, los mensajes persistentes y el contenedor guarda sus datos en el volumen `rabbitmq-data`. Con un mensaje en una cola, `docker compose rm -sf rabbitmq && docker compose up -d rabbitmq`: el mensaje sigue ahí.

## Balanceo y caída controlada (ADR-012 y ADR-010)

**Qué se muestra:** el gateway reparte los pedidos entre las dos réplicas de Inventario; se apaga una a propósito y la tienda sigue respondiendo.

**Cómo explicarlo:**

- **Balanceo:** "Inventario y Catálogo tienen dos réplicas. El gateway nginx reparte por turnos (round robin). Si una réplica falla 2 veces en 10 segundos, la saca por 10 segundos, y si no puede conectarse, reintenta en la otra. Funciona porque las réplicas no guardan estado en memoria: el stock está en MySQL."
- **Caída controlada:** "Es una falla que provoco a propósito, con una hipótesis previa, para comprobar que el sistema la contiene, la detecta y se recupera."

### Antes de empezar

- Todo en PowerShell. `docker compose ps inventario` tiene que mostrar dos réplicas `healthy`.
- Abrir Grafana (http://localhost:3000), tablero **FAV · Estado general**, fila **Balanceo**, y Mailpit (http://localhost:8025).
- En otra terminal, dejar tráfico constante (se corta con Ctrl+C). Empezar un minuto antes, para que el gráfico tenga datos:

  ```powershell
  while ($true) { curl.exe -s -o NUL -w '%{http_code} ' "http://localhost:8080/inventario/v1/disponibilidad?variantes=var-remera-basica-blanca-m"; Start-Sleep -Milliseconds 250 }
  ```

### 1. El reparto

1. En Grafana, **Pedidos por réplica**: las dos líneas de Inventario van parejas.
2. Lo mismo en el log del gateway, que anota qué réplica atendió cada pedido (medido: 20 pedidos, 10 a cada una):

   ```powershell
   docker compose logs gateway --no-log-prefix --since 10s | Select-String '/v1/disponibilidad' | % { ($_.Line | ConvertFrom-Json).upstream } | Group-Object | Select-Object Name,Count
   ```

### 2. La caída

1. Decir la hipótesis: "si cae una réplica, la otra atiende todo, el comprador no ve errores y llega un aviso".
2. Apagar **una** réplica (`docker compose stop inventario` apagaría las dos):

   ```powershell
   docker stop fav-del-universo-inventario-2
   ```

3. La terminal del tráfico sigue en `200`. Algún pedido puede tardar hasta 1 s: es el timeout de conexión antes de pasar a la otra réplica.
4. Repetir el comando del log después de unos 10 s: queda una sola réplica. En Grafana, **Réplicas respondiendo** baja de 6 a 5.
5. Cerca del minuto llega a Mailpit el mail de `ReplicaCaidaInventario` (medido: 57 s). Cómo se genera el aviso está en [Alertas](#alertas-adr-011-y-adr-012).

### 3. La recuperación

1. Encenderla:

   ```powershell
   docker start fav-del-universo-inventario-2
   ```

2. Repetir el comando del log: vuelven a aparecer las dos, sin tocar nginx. Después llega el mail de alerta resuelta.
3. Cerrar con el [POSTMORTEM](POSTMORTEM.md): en el ensayo, con una réplica caída durante 90 s, 155 consultas y 153 reservas sin ningún error.

Para mostrar la caída de una dependencia externa, usar la del gimnasio: [FAV le repone al gimnasio](#3-fav-le-repone-al-gimnasio), paso 3.

### Si preguntan

- **¿Cómo detecta nginx la caída?** De forma pasiva: cuando falla un pedido real. Además consulta el DNS de Docker cada 5 s, y así entran y salen las réplicas. Prometheus también las revisa cada 5 s, pero solo para avisar: no las saca del reparto.
- **¿Por qué round robin y no `least_conn`?** Los pedidos son cortos y parecidos, así que no cambia mucho, y round robin es más fácil de verificar. La desventaja: no nota si una réplica está lenta y le sigue mandando la mitad.
- **¿Qué sigue siendo un punto único de falla?** El gateway, que es un solo contenedor, y el MySQL de Inventario, que comparten las dos réplicas. Están aceptados y documentados en ADR-012.
- **¿Por qué en el gráfico la réplica cae de a poco y no de golpe?** La caída es inmediata, pero **Pedidos por réplica** muestra el promedio del último minuto (`rate(...[1m])`), por eso baja y sube en rampa. Sin promediar se ve en **Estado de cada réplica** y en el log del gateway.

## Alertas (ADR-011 y ADR-012)

**Qué se muestra:** se cae una réplica de Inventario, la tienda sigue andando y el sistema avisa solo.

**Cómo explicarlo:** "Prometheus consulta las métricas de cada servicio y evalúa las reglas. Si una condición se mantiene el tiempo definido (30 s para una réplica), la pasa a Alertmanager, que agrupa y manda el mail. El tiempo de espera evita avisar por un corte de un segundo."

### Antes de empezar

- Abrir Prometheus (http://localhost:9090/alerts), Alertmanager (http://localhost:9093), Mailpit (http://localhost:8025) y Grafana, tablero **FAV · Estado general**.

### Una réplica caída

1. En PowerShell: `docker stop (docker compose ps -q inventario | Select-Object -First 1)`
2. Navegar la tienda: sigue funcionando con la otra réplica. Mientras tanto, contar la explicación de arriba.
3. En Prometheus, `ReplicaCaidaInventario` pasa a *Pending* y a *Firing* (medido: 57 s). Aparece en Alertmanager y llega el mail a Mailpit. En Grafana, **Estado de cada réplica** muestra la caída.
4. `docker compose start inventario`: la alerta se resuelve y llega su mail (medido: 1 minuto).

Una compra rechazada por falta de stock (`409`) no dispara alertas: es un rechazo del negocio, no una falla.

Para ensayar todo el ciclo, en Git Bash: `bash observabilidad/probar_alertas.sh ReplicaCaidaInventario`

## Logs: seguir una compra y un error (ADR-020 y ADR-021)

**Qué se muestra:** con un solo identificador se ve todo lo que pasó con una compra, en todos los servicios.

**Cómo explicarlo:** "El gateway le pone a cada pedido un track id. Cada servicio lo anota en sus logs y se lo pasa al siguiente. Los logs van a una base MySQL común, y en Grafana filtro por ese id."

Todo en Grafana, tablero **FAV · Logs**, panel **Tiempos del flujo**.

### 1. Una compra por transferencia

Antes: comprar en la tienda con una cuenta, pagando por transferencia, y confirmar la transferencia en el panel. En **Buscar**, poner el email del comprador y tocar el track id.

| # | Servicio | Mensaje | Qué decir |
| --- | --- | --- | --- |
| 1 | catalogo | `pedido http` `/v1/variantes` | Ventas le pregunta a Catálogo la prenda y el precio: no confía en el del navegador |
| 2 | inventario | `reserva creada` | Se aparta el stock; vence en 48 h si no se paga |
| 3 | ventas | `venta creada` | La venta queda pendiente de pago. Todo esto tardó unos 30 ms |
| 4 | ventas | `mail enviado` (2) | Compra realizada y datos para transferir. Salen aparte: el comprador no espera al mail |
| 5 | ventas | `pago por transferencia registrado` | El administrador confirma en el panel |
| 6 | inventario | `operación sobre la reserva` → `CONFIRMADA` | La reserva pasa a venta firme |
| 7 | ventas | `reserva confirmada: la venta queda pagada` | |
| 8 | ventas | `mail enviado` (2) | Pago aprobado al comprador y venta nueva al administrador |

La columna **Réplica** dice cuál de las dos de Inventario atendió.

### 2. Un error: la base de Inventario caída

En PowerShell. Apaga la base, hace un pedido y la vuelve a encender:

```powershell
$K = (docker compose exec -T gateway printenv CAPACIDAD_API_KEY).Trim()
$ID = "error-demo-$(Get-Date -Format HHmmss)"
docker compose stop mysql-inventario
curl.exe -s -w ' HTTP %{http_code}' -X POST http://localhost:8080/v1/pedidos -H "X-API-Key: $K" -H "Idempotency-Key: $ID" -H "X-Correlation-Id: $ID" -H "Content-Type: application/json" -d '{\"items\":[{\"varianteId\":\"var-remera-basica-blanca-m\",\"cantidad\":1}]}'
docker compose start mysql-inventario
$ID
```

Responde `503 NO_DISPONIBLE` en unos 4,5 s. Pegar el id que imprime en **Track id**:

| Servicio | Nivel y mensaje | Qué decir |
| --- | --- | --- |
| catalogo | info `pedido http` 200 | Catálogo anda bien |
| inventario | warn `la base no está disponible` | Acá está la causa |
| inventario | error `pedido http` 503 | Responde "no disponible", no un error interno |
| ventas | warn `reintentando la llamada a Inventario` (intentos 2 y 3) | Reintenta con la misma clave, así no reserva dos veces |
| ventas | warn `dependencia no disponible` | A los 4,5 s se rinde, antes de que corte el gateway (5 s) |
| ventas | error `pedido http` 503 | El cliente recibe que puede reintentar |

**Cómo encontrarlo sin saber el id:** en el filtro **Nivel** elegir `error`, o mirar el panel **Advertencias y errores por servicio**, y tocar el track id.

## Pago que llega tarde (RN-14)

**La pregunta:** ¿qué pasa si Mercado Pago aprueba el pago justo cuando la reserva venció?

**Cómo explicarlo:** "El pago tardío no se confirma solo, porque el stock ya pudo venderse a otro. La venta queda *A verificar* y se avisa al administrador."

Decide Inventario, según cuándo le **llega** la confirmación:

| Cuándo llega | Reserva | Venta |
| --- | --- | --- |
| Antes de los 20 min | *Confirmada* | *Pagada* |
| Después de los 20 min | *Vencida*, y el stock se libera | *A verificar*, con mail al administrador |

- **Si el comprador pagó en el minuto 19 pero el aviso llega en el 21**, también queda *A verificar*.
- **Si el pago y el vencimiento coinciden**, Inventario bloquea la fila de la reserva (`SELECT … FOR UPDATE`): pasa uno primero y el otro espera. Nunca queda confirmada y vencida a la vez.
- **Con transferencia es igual**, con un plazo de 48 h.
- **Pendiente:** cómo se resuelve una venta *A verificar* (reintegro o reasignación) falta definirlo con el cliente (SPEC §12).

## Capacidades compartidas entre grupos (ADR-008 y ADR-018)

**Qué se muestra:** un grupo le compra a FAV, FAV le repone ropa a otro, y cada uno puede hacer solo lo que su clave permite.

**Cómo explicarlo:** "Publicamos una capacidad, catálogo y pedidos, y consumimos otra, la consignación del gimnasio. Cada una tiene un contrato OpenAPI. Los sistemas hablan por HTTP y nadie toca la base del otro."

```
Proveedores ──(catálogo, disponibilidad, pedidos)──► FAV
Gimnasio ─────(catálogo, disponibilidad)───────────► FAV
FAV ──────────(reponer, ver stock y ventas)────────► Gimnasio
```

### Qué puede hacer cada grupo

| Operación | Dónde | Proveedores | Gimnasio | FAV |
| --- | --- | --- | --- | --- |
| Ver catálogo y precios: `GET /v1/productos` | FAV | Sí | Sí | Es el dueño |
| Ver unidades disponibles: `GET /v1/disponibilidad` | FAV | Sí | Sí | Es el dueño |
| Hacer un pedido: `POST /v1/pedidos` | FAV | Sí | No (`401`) | Confirma la transferencia en el panel |
| Consultar un pedido: `GET /v1/pedidos/{id}` | FAV | Sí | No (`401`) | Lo ve en el panel |
| Enviar una reposición: `POST /api/v1/consignaciones/reposiciones` | Gimnasio | No | La recibe y suma el stock | Sí, desde el panel |
| Ver stock y ventas en consignación: `GET /api/v1/consignaciones/stock` | Gimnasio | No | Es el dueño | Sí, desde el panel |

Ningún grupo entra al panel de FAV: pide un token de administrador, y la clave de grupo no sirve ahí (`401`).

### Cómo se valida

| | Capacidad que publicamos | Capacidad que consumimos |
| --- | --- | --- |
| **Quién llama** | Clave propia de cada grupo en `X-API-Key`. La valida el gateway antes de llegar al servicio | FAV manda su clave en `X-API-Key` y `proveedorId=fav`. La valida el gimnasio |
| **Dónde está la clave** | En el `.env` de FAV: `CAPACIDAD_API_KEY` (proveedores) y `CAPACIDAD_API_KEY_GIMNASIO` | En el `.env` de FAV: `GIMNASIO_API_KEY`. Nunca llega al navegador |
| **Datos** | El servicio: 1 a 20 variantes, 1 a 10 unidades de cada una, prenda publicada, stock suficiente. El precio lo calcula FAV | FAV: cantidad mayor a 0 y stock físico suficiente. El gimnasio valida lo suyo |
| **Repetidos** | `Idempotency-Key` obligatoria: la misma clave devuelve el mismo pedido | FAV reintenta siempre con la misma clave y referencia: no se suma dos veces |
| **Abuso o caída** | 60 pedidos por minuto por grupo, con ráfagas de 20; el exceso recibe `429` | Timeout de 3 s, circuit breaker (5 fallas) y reintentos guardados en la base, de 5 s a 5 min |
| **Contrato** | `docs/contracts/catalogo-pedidos-v1.openapi.yaml` (1.3.0) | `docs/contracts/externos/gimnasio/` (1.0.0) |
| **Tests de contrato** | Ventas e Inventario, contra el YAML | Cliente del gimnasio, contra su YAML |

### Antes de empezar

En Git Bash. Las claves se leen del gateway, así no aparecen en pantalla:

```bash
PROV=$(docker compose exec -T gateway printenv CAPACIDAD_API_KEY | tr -d '\r')
GIM=$(docker compose exec -T gateway printenv CAPACIDAD_API_KEY_GIMNASIO | tr -d '\r')
B=http://localhost:8080
V=var-remera-basica-blanca-m
```

En local, el gimnasio es un simulador: siempre devuelve el mismo stock, aunque se le envíen reposiciones. Para ver subir el número hace falta el real, en la nube.

### 1. El grupo de proveedores compra

1. Ver el catálogo y cuántas remeras hay:

   ```bash
   curl -s -H "X-API-Key: $PROV" $B/v1/productos | head -c 600
   curl -s -H "X-API-Key: $PROV" "$B/v1/disponibilidad?variantes=$V"
   ```

2. Pedir 2 remeras → `PENDIENTE_DE_PAGO`, con el total, el alias y el vencimiento a 48 h:

   ```bash
   K=demo-$(date +%s)
   pedir() { curl -s -X POST $B/v1/pedidos -H "X-API-Key: $1" -H "Idempotency-Key: $K" -H "Content-Type: application/json" \
     -d "{\"referenciaExterna\":\"OC-DEMO\",\"items\":[{\"varianteId\":\"$V\",\"cantidad\":$2}]}"; echo; }
   pedir "$PROV" 2
   ```

3. Repetir `pedir "$PROV" 2`: mismo `pedidoId`, y la disponibilidad bajó 2, no 4.
4. `pedir "$PROV" 3`: misma clave con otro cuerpo → `409 CLAVE_IDEMPOTENCIA_REUTILIZADA`.
5. En el panel, abrir la venta (canal *grupo externo*) y confirmar la transferencia. A los pocos segundos, el pedido figura `PAGADO`:

   ```bash
   curl -s -H "X-API-Key: $PROV" $B/v1/pedidos/PEGAR-EL-PEDIDO-ID
   ```

**Por dentro:** gateway → Ventas → Catálogo (precio) → Inventario (aparta el stock online). Es la misma reserva que usa la tienda.

### 2. El gimnasio mira, pero no pide

```bash
curl -s -H "X-API-Key: $GIM" "$B/v1/disponibilidad?variantes=$V"   # 200
pedir "$GIM" 1                                                      # 401: su clave no habilita pedidos
curl -s $B/v1/productos                                             # 401: sin clave
```

### 3. FAV le repone al gimnasio

1. Panel > **Gimnasio**: stock y ventas de cada prenda allá.
2. Enviar 1 unidad: baja el stock **físico** de FAV y la entrega queda *pendiente*; en menos de 10 s, *confirmada*.
3. `docker compose stop gimnasio-mock` y enviar otra: queda pendiente y **no** se devuelven las unidades, porque la entrega pudo haber llegado. La tienda sigue vendiendo.
4. `docker compose start gimnasio-mock`: se confirma sola. Si saltó `CircuitoGimnasioAbierto`, se apaga sola (medido: 26 s).

**Qué hace FAV según la respuesta del gimnasio:**

| Responde | Estado | ¿Vuelve el stock a FAV? |
| --- | --- | --- |
| `201` | Confirmada | No |
| `400`, `413`, `415` o `422`, con el código del contrato | Rechazada | Sí |
| `401` o `403` | Bloqueada: hay que corregir la clave. Reintenta cada 5 min | No |
| `409` | Requiere revisión con el gimnasio | No |
| Timeout, `5xx` o sin conexión | Pendiente: reintenta con la misma clave | No |

### Si preguntan

- **¿Por qué una clave y no un token?** Llama un sistema, no una persona. Una clave por grupo alcanza y se puede cambiar sin afectar al otro.
- **¿Por qué el gimnasio recibe `401` y no `403` al pedir?** Así lo define nuestro contrato: "falta la clave, no es válida o no habilita la operación".
- **¿Y si el gimnasio cambia su contrato?** Lo detecta el test de contrato al actualizar el YAML. En ejecución, una respuesta rara no se toma como stock cero ni devuelve unidades.
- **¿Se puede apagar lo que publicamos?** Sí, con `CAPACIDAD_PUBLICA_ACTIVA=false`. La tienda sigue igual.
- **Límites conocidos:** el pedido no guarda qué grupo lo hizo (hoy solo uno puede pedir) y no avisamos cuando cambia de estado: el grupo consulta.

## Preguntas de teoría

### Mensajería síncrona y asíncrona (ADR-005)

| | Síncrona (HTTP) | Asíncrona (RabbitMQ) |
| --- | --- | --- |
| Quien llama | Espera la respuesta | Deja el mensaje y sigue |
| Si el otro está caído | Falla: hacen falta timeout y reintentos | El mensaje espera y llega después |
| A favor | Simple, se sabe el resultado al instante | Desacopla: uno no depende del otro |
| En contra | La falla se propaga a quien llama | El efecto se demora y puede llegar repetido |
| En FAV | Ventas → Inventario: reservar (hay que saber ya si hay stock) | `ReservaVencida` y `ProductoCambiado` |

**Frase:** "Síncrono cuando necesito la respuesta para seguir; asíncrono cuando el efecto puede esperar."

**Ojo:** *confirmar* la reserva es una llamada HTTP (síncrona con Inventario), pero la hace un proceso de Ventas en segundo plano, así que el comprador no la espera.

### Fuzziness de Elasticsearch (ADR-006)

Usa la **distancia de Damerau-Levenshtein**: cuenta cuántos cambios hay entre dos palabras. Un cambio es agregar, borrar o reemplazar una letra, o invertir dos letras vecinas. Lucene, el motor de Elasticsearch, lo resuelve con autómatas de Levenshtein, sin comparar contra cada palabra del índice.

Usamos `fuzziness: AUTO`, que depende del largo de la palabra:

| Letras | Cambios permitidos |
| --- | --- |
| 1 o 2 | 0 |
| 3 a 5 | 1 |
| 6 o más | 2 |

El largo se mide después del análisis en español (sin acentos y reducido a la raíz). Además, con `operator: and` tienen que aparecer todas las palabras.

**Para mostrar:** buscar `pantlon` en la tienda (falta una letra). Sin ensayar: probarlo antes.

### Caché: qué se gana y qué se paga

Qué se cachea y qué no: ver [Qué se cachea](#qué-se-cachea).

| Beneficios | Contras |
| --- | --- |
| Más de 99 % menos de consultas a MongoDB (medido) | El dato puede quedar viejo (hasta 36 min si se cambia por fuera del panel) |
| Aguanta más carga: con MongoDB limitado a 0,25 CPU, 0 % de fallos contra 19 a 40 % sin caché (medido) | Invalidar es difícil: cualquier cambio vacía toda la caché |
| Si Memcached cae, la tienda sigue | Una pieza más para operar y vigilar |
| | Arranca vacía: las primeras lecturas van a MongoDB |

**Frase:** "La justificamos por capacidad, no por latencia: en condiciones normales la diferencia de tiempo no fue concluyente."

### Balanceo de carga (ADR-012)

**Round robin:** nginx reparte los pedidos por turnos, uno a cada réplica. Es simple y se verifica fácil, pero no mira si una réplica está ocupada.

| Otro mecanismo | Cómo elige | Cuándo conviene |
| --- | --- | --- |
| **Least connections** (`least_conn`) | La réplica con menos conexiones activas | Pedidos de duración muy distinta |
| IP hash (`ip_hash`) | Según la IP del cliente: siempre la misma réplica | Si la réplica guarda la sesión en memoria |
| Por peso (`weight`) | Más pedidos a la que tiene más peso | Máquinas de distinta potencia |

No necesitamos `ip_hash`: las réplicas no guardan estado.

### Capas y hexagonal (ADR-002)

| | Capas | Hexagonal (puertos y adaptadores) |
| --- | --- | --- |
| Estructura | Handler → Service → Repository | Núcleo (dominio y aplicación) al centro, adaptadores alrededor |
| Dependencias | De arriba hacia abajo, hacia los datos | Hacia el núcleo, que declara las interfaces (puertos) |
| Costo | Poco código | Más archivos e interfaces |
| En FAV | Catálogo y Usuarios | Inventario y Ventas |

**Por qué hexagonal:** porque **aísla el núcleo de los agentes externos**. Las reglas (no vender de más, no cobrar dos veces) no saben si detrás hay MySQL, RabbitMQ, Mercado Pago o el gimnasio. Así se prueban con dobles y, si cambia un proveedor, cambia su adaptador.

**Por qué capas en los otros:** Catálogo y Usuarios tienen pocas reglas, casi todo altas, ediciones y lecturas. Los puertos agregarían piezas sin nada que proteger.

**Para mostrar:** `services/inventario/internal/` (`dominio`, `aplicacion`, `puertos`, `adaptadores`) al lado de `services/catalogo/internal/` (`handler`, `service`, `repository`).

## Conectarse a la VM por SSH

SSH abre una terminal en la VM de Azure desde la PC. No usa contraseña: la clave es el archivo `.pem`, que nunca se comparte ni se sube al repo.

### 1. Entrar

La VM tiene que estar prendida (portal de Azure → Virtual machines → **Start**). En PowerShell:

```powershell
ssh -i "$HOME\.ssh\vm-fav_key.pem" azureuser@fav-ucc.chilecentral.cloudapp.azure.com
```

Si es la primera vez, pregunta si confiás en el equipo: `yes`. Cuando el prompt cambia a `azureuser@vm-fav:~$`, los comandos ya corren en la VM.

### 2. Ver que todo esté bien

```bash
cd ~/fav                                # acá están el código y el .env
docker compose ps                       # todos Up; los que tienen healthcheck, healthy
docker compose logs --tail 50 gateway   # últimas líneas de un servicio
```

### 3. Ver Grafana, Prometheus y los mails de la nube

No están abiertos a internet: se ven por un túnel. En **otra** PowerShell, y dejándola abierta:

```powershell
ssh -i "$HOME\.ssh\vm-fav_key.pem" -L 13000:localhost:3000 -L 18025:localhost:8025 -L 19090:localhost:9090 azureuser@fav-ucc.chilecentral.cloudapp.azure.com
```

| Qué | Nube (por el túnel) | Local |
| --- | --- | --- |
| Grafana | http://localhost:13000 | http://localhost:3000 |
| Mailpit | http://localhost:18025 | http://localhost:8025 |
| Prometheus | http://localhost:19090 | http://localhost:9090 |

Los puertos empiezan con 1 para no chocar con el sistema local.

### 4. Salir

`exit`. El sistema sigue corriendo en la VM.

### Si falla

| Mensaje | Qué hacer |
| --- | --- |
| `Connection timed out` | La VM está apagada, o el firewall de Azure (NSG) no permite el puerto 22 desde tu IP, por ejemplo en la red de la facultad. Probar con los datos del celular |
| `Permission denied (publickey)` | Revisar que el usuario sea `azureuser` y la ruta del `.pem` |
| `UNPROTECTED PRIVATE KEY FILE` | `icacls "$HOME\.ssh\vm-fav_key.pem" /inheritance:r /grant:r "${env:USERNAME}:R"` |
| `no configuration file provided` | Falta `cd ~/fav` |

**Nunca** `docker compose down -v` en la VM: borra las bases y los certificados.
