# ADR-017 · Frontend: tecnología y cómo se sirve

| | |
|---|---|
| **Estado** | Aceptada |
| **Fecha** | 05/11/2026 |
| **Decisión de la consigna** | Adicional. Completa D2 y D12 |
| **Relacionadas** | ADR-001 (carrito en el navegador), ADR-006 (disponibilidad), ADR-012 (gateway), ADR-016 (token) |

## Contexto

El sistema necesita una tienda y un panel web. La tecnología es libre (ARCHITECTURE §1). El carrito vive en el navegador y la tienda habla solo con el gateway (ADR-001). Compose tiene que levantar todo con un solo comando.

## Criterios

1. Que se pueda explicar y mantener con el tiempo que queda hasta la presentación.
2. Un solo punto de entrada para el navegador, sin configuración de CORS.
3. Que la tienda se siga viendo si cae un servicio.

## Decisión

| Tema | Decisión |
|---|---|
| **Tecnología** | React con Vite, en JavaScript. Rutas con React Router |
| **Cómo se sirve** | Se compila a archivos estáticos y los entrega un contenedor nginx, sin puerto publicado |
| **Por dónde se entra** | Por el gateway: `/` va al frontend y las rutas de la API van a los servicios. Mismo origen, sin CORS |
| **Rutas de API inexistentes** | El gateway responde `404` en JSON bajo `/v1/`, `/ventas/` y `/usuarios/`. Si no, recibirían la página de la tienda con un `200` |
| **Tipografías** | Incluidas en el paquete (`@fontsource`). La tienda no depende de un servicio externo |
| **Sesión** | El token se guarda en `sessionStorage`. Se borra al cerrar la pestaña y no se comparte entre pestañas. Sin refresh token (ADR-001): al vencer, hay que volver a ingresar. El frontend lo lee solo para mostrar el email y saber cuándo vence; lo valida el gateway (ADR-016) |
| **Clave de idempotencia** | La genera el navegador y se guarda en `sessionStorage` junto con el contenido del pedido (compra o venta del local). El mismo pedido reintentado usa la misma clave (HU-11.8); si cambió, una nueva |
| **Volver de Mercado Pago** | El pago se abre en otra pestaña y la tienda sigue abierta. Con cuenta, la tienda consulta el estado cada 3 s mientras está pendiente. Sin cuenta no hay de dónde consultarlo (RN-24): se informa por mail |
| **Datos al cerrar la sesión** | "Salir" borra el token, las compras guardadas en la pestaña y la clave de idempotencia. No se muestra una compra de otra cuenta en una computadora compartida. El carrito se conserva, porque no es de la cuenta sino del navegador (HU-10.4) |
| **Panel** | En la misma aplicación, en `/panel`, solo para el rol administrador. Esconderlo es comodidad: cada pedido lo autoriza el gateway con el rol del token (ADR-016) |
| **Composición** | Productos y unidades disponibles se piden por separado y el frontend junta las respuestas (ADR-006) |
| **Stock visible** | El comprador ve las unidades online disponibles, sin físico ni reservadas (HU-01.5). La ficha y el carrito no dejan pedir más. Es un dato del momento: la reserva la decide Inventario al comprar (`409 STOCK_INSUFICIENTE`) |

## Alternativas consideradas

| Alternativa | Por qué se descartó |
|---|---|
| **Páginas generadas por el servidor** (Next.js) | Suma un servidor Node más para operar, sin una necesidad concreta |
| **HTML y JavaScript sin framework** | Sin dependencias, pero el carrito, los filtros y el panel requieren estado que habría que resolver a mano |
| **Frontend en otro origen, con CORS** | Más configuración y un segundo punto de entrada público |
| **Token en `localStorage`** | Queda guardado aunque se cierre el navegador. En una computadora compartida, el siguiente entra con la cuenta anterior |
| **Token en una cookie `HttpOnly`** | El JavaScript no puede leerla, así que es la opción más resistente a XSS. Exige cambiar el gateway y protegerse de CSRF, y no se llega con el tiempo disponible |

## Consecuencias

**Positivas**

- El navegador ve un solo origen, y el gateway registra y limita todo el tráfico.
- Sin Inventario, la tienda sigue mostrando las prendas y avisa que no puede consultar el stock.

**Negativas aceptadas**

- **El stock online queda a la vista de cualquiera,** también de la competencia, porque la ruta es pública. Se decidió así para que el comprador sepa cuánto hay y HU-10.2 avise antes de comprar. A confirmar con el cliente.
- **Una falla de XSS podría leer el token,** porque `sessionStorage` es accesible desde JavaScript. React escapa lo que muestra y el token vence en 1 hora, pero el riesgo existe.
- **Abrir la tienda en otra pestaña pide ingresar de nuevo.**
- **El invitado no ve el resultado del pago en la pantalla,** solo en el mail (RN-24). Los datos para pagar se ven en la pestaña donde compró.
- **El total final recién se ve después de reservar,** porque una promoción puede depender del medio de pago y no hay una ruta pública que lo calcule antes. Si no le conviene, el comprador puede cancelar.
- **Las opciones del filtro de color** salen de los primeros 100 productos, porque el color es texto libre y no hay una ruta de colores.
- **Los talles y las categorías** están repetidos en el frontend (RN-02, RN-17), porque no hay una ruta pública que los liste.
- **Ordenar el stock del panel por una cantidad trae todos los productos** de los filtros, porque Catálogo pagina sin conocer el stock. Con el catálogo de FAV son pocas consultas; con uno mucho más grande sería lento.

## Pendientes

- Las fotos reales: sin foto, o si no carga, se muestra una ilustración de la prenda en el color elegido, según la categoría y el nombre.

## Validación

El 05/11/2026, en un navegador real (Edge) y por el gateway: catálogo, búsqueda, filtros, orden, promociones, ficha, carrito, avisos de sin stock y de prenda despublicada, y vista de celular. Con Inventario caído se ven las prendas con un aviso, sin marcarlas "sin stock", y no se puede agregar al carrito. Con Catálogo caído aparece un mensaje claro, y "Reintentar" recupera la tienda cuando vuelve. Registro, inicio de sesión, cierre y sesión vencida, compra con los dos medios y "Mis compras", también en el navegador.
