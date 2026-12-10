# ADR-021 · Búsqueda de logs por cliente

| | |
|---|---|
| **Estado** | Aceptada · Implementada y validada en local (09/12/2026) |
| **Fecha** | 09/12/2026 |
| **Decisión de la consigna** | D11 · Observabilidad. Amplía [ADR-020](ADR-020-logs-y-track-id-modelo-catedra.md): qué guarda cada línea de log y cómo se busca |
| **Relacionadas** | [ADR-020](ADR-020-logs-y-track-id-modelo-catedra.md) (logs en MySQL y track id), [ADR-016](ADR-016-validacion-del-token-en-el-gateway.md) (el gateway pasa la identidad), [ADR-001](ADR-001-limites-de-los-servicios.md) y [ADR-003](ADR-003-persistencia.md) (una base por servicio) |

## Contexto

Con ADR-020, una compra se sigue por su track id. Pero el track id solo lo tiene quien vio la respuesta. El caso real es otro: **un cliente se queja de una compra de hace dos días.** El cliente conoce su email; no conoce su track id ni su id de usuario.

Antes de esta decisión:

- Las líneas de Ventas tenían el `venta_id`, pero ninguna línea tenía el email ni el usuario.
- El email y el track id de cada venta están en la base de Ventas, pero esa base es privada de Ventas (ADR-003).
- El tablero "FAV · Logs" solo filtraba por track id, y mostraba los últimos 30 minutos.

## Criterios

1. **Encontrar lo que hizo un cliente con lo que el cliente sabe:** su email, o el id de la venta del mail.
2. **Que Grafana no lea la base de un servicio:** la observabilidad lee `mysql-logs`, nada más.
3. **Que la búsqueda no recorra toda la tabla:** después de una prueba de carga hay millones de filas (ADR-020).
4. **Que funcione en los volúmenes que ya existen,** en local y en la VM, sin pasos manuales.

## Decisión

### 1. Qué se guarda

| Línea | Agrega | De dónde sale |
|---|---|---|
| Todas las de un pedido con token | `usuario_id` y `email` | El middleware toma `X-User-Id` y `X-User-Email`, que pone el gateway después de validar el token (ADR-016), y el escritor de logs los suma a cada línea de ese pedido |
| "venta creada" | `email` del comprador | La venta. Así se encuentra también la compra de un invitado |
| "sesión iniciada", "inicio de sesión fallido" (nuevas, en Usuarios) | `email`, `usuario_id`, `motivo` | El pedido de inicio de sesión. La contraseña nunca |
| "usuario registrado" | `email` | El alta |

- **No se puede falsear:** el gateway pisa o vacía `X-User-*` en todas sus rutas, así que lo que manda el navegador no llega a los servicios. Al implementar esta decisión se encontró que las rutas sin encabezados propios (por ejemplo `/v1/productos`) dejaban pasar un `X-User-Email` inventado hasta los logs; desde el 09/12/2026 el gateway los vacía en todas.
- **Si la línea ya trae `email`,** se respeta (el del invitado).
- **Los datos son de una demo, ficticios:** guardar el email en los logs no tiene costo de privacidad en este TP. Con clientes reales, ver Consecuencias.

### 2. Columnas e índices en `app_logs`

[`observabilidad/mysql-logs-init/001_busqueda.sql`](../../observabilidad/mysql-logs-init/001_busqueda.sql) agrega tres columnas calculadas desde `atributos`, cada una con índice:

| Columna | Valor |
|---|---|
| `email` | `atributos.email`, en minúsculas (Raúl puede escribir `Raul@…`) |
| `usuario_id` | `atributos.usuario_id` |
| `venta_id` | `atributos.venta_id` |

- **Virtuales:** no ocupan lugar en la tabla; solo el índice.
- **Los servicios no cambian lo que insertan:** las columnas se calculan solas.
- **Recortadas** a su largo máximo, para que un valor largo no haga fallar el INSERT de la línea.

**Se aplica con `mysql-logs-init`**, un contenedor de arranque como `catalogo-init`: cada vez que se levanta, aplica la migración si falta y termina. Los scripts de `observabilidad/mysql-logs/` solo corren al crear el volumen, y en local y en la VM el volumen ya existe. Con un volumen nuevo, espera a que MySQL termine de crearse antes de conectarse.

### 3. Tablero "FAV · Logs"

- **Campo "Buscar"**: email, id de usuario o id de venta.
- **Panel "Actividad del cliente"**: un pedido (track id) por fila, el más nuevo arriba, con qué pasó en orden (por ejemplo, `POST /v1/sesiones → 401 · inicio de sesión fallido`), servicios, avisos y errores, email y venta. Tocar el track id abre su traza en los paneles de ADR-020.
- **También aparecen los track ids que comparten una venta** con los encontrados: así sale el aviso de pago de Mercado Pago, que llega con otro track id.
- **Rango por defecto: 7 días** (antes, 30 minutos).

**La demo:** "Raúl se queja de su compra" → en "Buscar", su email → sus inicios de sesión, "Mis compras" y la compra → tocar la compra → su traza completa.

## Alternativas consideradas

| Alternativa | Por qué se descartó |
|---|---|
| **Grafana lee la base de Ventas** (email → venta → track id) | Casi sin código, pero Grafana quedaría atado a las tablas de Ventas, y un cambio de esquema rompería el tablero sin que Ventas se entere (ADR-003). Además, solo encontraría compras, no el resto de lo que hizo el cliente |
| **Guardar solo el `usuario_id`** | El cliente no conoce su id, y la relación email → usuario está en la base de Usuarios: vuelve el problema anterior. Un invitado no tiene usuario |
| **Buscar en el JSON de `atributos` sin columnas** | Sin cambiar el esquema, pero cada búsqueda recorre todas las líneas del rango |
| **Aplicar la migración a mano en cada base** | Un paso más en cada despliegue, fácil de olvidar. El contenedor de arranque lo hace solo |
| **Id de sesión del navegador** (un header del frontend) | Uniría también lo que un invitado miró antes de comprar. Toca el frontend, el gateway y los cuatro servicios: queda como mejora posible |

## Consecuencias

**Positivas**

- Lo que hizo un cliente se encuentra con su email o con el id de la venta, en la última semana o en el rango que se elija.
- Grafana sigue leyendo solo `mysql-logs`.
- La búsqueda usa índices.
- Las migraciones de `mysql-logs` ya tienen dónde vivir.

**Negativas aceptadas**

- **Datos personales en los logs:** el email queda en `app_logs`, donde nadie puede borrar y no hay retención (ADR-020, Pendientes). Con clientes reales habría que guardar solo el `usuario_id`, o borrar por antigüedad.
- **Un invitado que solo mira no deja rastro con su nombre:** ver productos no pasa por la validación del token, y el invitado no tiene token. Se lo encuentra desde que compra.
- **Las llamadas internas no llevan la identidad:** cuando Ventas llama a Inventario o a Catálogo, esas líneas no tienen el email, pero comparten el track id y aparecen igual en la búsqueda.
- **Tres índices más** que se actualizan en cada INSERT.

## Pendientes

- **Efecto de los índices en la escritura bajo carga:** no se midió. ADR-020 midió la escritura sin ellos.
- **Retención de los logs [?]:** sigue abierta (ADR-020).

## Validación (09/12/2026, en local)

| Prueba | Resultado |
|---|---|
| Tests unitarios | El escritor agrega el usuario del contexto y respeta el email de la línea; el middleware toma la identidad del gateway; Usuarios registra los inicios de sesión sin la contraseña |
| Test de integración contra MySQL real | Con la migración aplicada, una línea con usuario se encuentra por su email en minúsculas, en los cuatro servicios. Corre también en el CI |
| `mysql-logs-init` | Sobre el volumen existente: aplica la migración y, la segunda vez, la saltea. Sobre un volumen nuevo: espera a MySQL y la aplica. Los servicios siguen escribiendo |
| Columnas | Email en minúsculas; un valor de 400 caracteres se recorta a 254; sin JSON, vacías. `EXPLAIN` usa el índice del email |
| Escenario por el gateway | Alta, inicio de sesión fallido y exitoso, "Mis compras" y una compra de un usuario, y una compra de invitada. Buscar el email del usuario da sus 5 pedidos en orden; el de la invitada, su compra; el id de una venta pagada con Mercado Pago, la compra y el aviso de pago |
| Grafana | El tablero carga con la variable y el panel nuevos, y la consulta del panel responde por la API de Grafana |
| Encabezados falsos | Un `X-User-Email` inventado en `/v1/productos` y en "Mis compras" no llega a los logs; con token, se guarda el email real. `tienda.mjs` 44/44 y `errores.mjs` 37/37 |
| Navegador | Una compra con Mercado Pago de un usuario logueado, buscada por su email en Grafana: 2 filas, la compra completa (track id del navegador) y el aviso de pago (track id del webhook, que entra por compartir la venta). El clic en el track id abre su traza: 12 líneas de 3 servicios, desde el pedido a Catálogo hasta los mails de pago y de venta |

**Sin probar:** todo esto en la nube.
