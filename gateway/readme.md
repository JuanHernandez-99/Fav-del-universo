# API Gateway

Punto de entrada único del sistema: valida el token, rutea a los servicios y controla el tráfico.

> Estado: **funcionando**: nginx valida el token, rutea, balancea y limita el tráfico ([ADR-016](../docs/adr/ADR-016-validacion-del-token-en-el-gateway.md), [ADR-012](../docs/adr/ADR-012-balanceo.md)).

- Valida la firma y el vencimiento del JWT **sin llamar a Usuarios**, con njs (`njs/jwt.js`), descarta los encabezados de identidad que vengan del cliente y reenvía `X-User-Id`, `X-User-Email` y `X-User-Role` a los servicios ([ADR-001](../docs/adr/ADR-001-limites-de-los-servicios.md)).
- Aplica límite de pedidos (*rate limiting*): por grupo en la capacidad compartida, y por IP en el inicio de sesión, la tienda y las compras (`LIMITE_TIENDA`, `LIMITE_COMPRAS`). Detalle y valores en ADR-005.
- Valida la clave `X-API-Key` de los grupos externos y rutea `GET /v1/productos` a Catálogo, `GET /v1/disponibilidad` a Inventario, y `POST /v1/pedidos` y `GET /v1/pedidos/{id}` a Ventas ([ADR-008](../docs/adr/ADR-008-contrato-propio.md)).
- Recibe el aviso de pago de Mercado Pago y lo reenvía a Ventas.
- Deja pasar sin token la lectura de la tienda: `/catalogo/v1/tienda/productos` y `/inventario/v1/disponibilidad`. El resto de `/catalogo/` e `/inventario/` sigue siendo solo de administrador.
- Sirve la tienda en `/`, en el mismo origen que la API ([ADR-017](../docs/adr/ADR-017-frontend.md)).
- Si no queda ninguna réplica responde `503 NO_DISPONIBLE`, y si se supera un límite, `429 LIMITE_EXCEDIDO`, ambos en JSON y con `Retry-After`, como pide el contrato. Los errores de los servicios pasan tal cual.
- **No tiene lógica de negocio ni compone respuestas** de varios servicios.
- Balancea entre las dos réplicas de Inventario y las dos de Catálogo.
- Pasa el track id a cada servicio: respeta el `X-Correlation-Id` que trae el pedido (o `X-Track-ID`) si tiene hasta 100 caracteres ASCII; si no, genera uno. Devuelve los dos encabezados. Su log de acceso, con la réplica que atendió, queda en stdout: el gateway no escribe en `app_logs` ([ADR-020](../docs/adr/ADR-020-logs-y-track-id-modelo-catedra.md)).

**Después de cambiar su configuración, reiniciarlo:** `docker compose restart gateway`. nginx la arma al arrancar.

## Probar la validación del token

```bash
docker compose up -d --build
node gateway/pruebas/token.mjs
```

Fabrica tokens falsos (sin firma, firmados con otra clave, con el rol cambiado, vencidos) y comprueba roles, "Mis compras" y el funcionamiento con Usuarios caído. Si el `.env` cambia `ADMIN_EMAIL`, `ADMIN_PASSWORD` o `CAPACIDAD_API_KEY`, hay que pasarlas como variables de entorno. Último resultado, el 11/11/2026: 42 de 42.

## Probar las rutas de la tienda

```bash
node gateway/pruebas/tienda.mjs
```

Comprueba productos, filtros, paginación, promociones, unidades disponibles, que el resto siga protegido (también con `../`) y las caídas de Inventario y de Catálogo. Detiene y vuelve a levantar esos dos servicios, y deja datos de prueba en la base. Espera unos segundos después de reiniciar Inventario, por lo que explica [ADR-012](../docs/adr/ADR-012-balanceo.md), y hasta 10 s a que la búsqueda encuentre un producto recién publicado (retraso máximo de [ADR-006](../docs/adr/ADR-006-busqueda.md)). Último resultado, el 11/11/2026: 44 de 44.

## Probar sus errores

```bash
node gateway/pruebas/errores.mjs
```

Detiene y vuelve a levantar cada servicio. Si el `.env` cambia `CAPACIDAD_API_KEY`, hay que pasarla como variable de entorno. Último resultado, el 11/11/2026: 37 de 37. Decisión en [ADR-010](../docs/adr/ADR-010-resiliencia.md).

[Arquitectura §6](../docs/ARCHITECTURE.md)
