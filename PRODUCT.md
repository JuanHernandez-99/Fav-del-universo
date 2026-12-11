# Product

<!-- impeccable:product-schema 1 -->

Lo que el diseño del frontend tiene que respetar. El alcance y las reglas de negocio están en [`SPEC.md`](SPEC.md).

## Platform

web

## Users

- **Compradora (principal):** joven, de unos 18 a 30 años. Llega desde Instagram o WhatsApp y mira la tienda en el celular. Quiere ver si hay algo que le guste, en su talle y color, y comprarlo con o sin cuenta.
- **Administrador:** una sola persona, el cliente. Desde el panel maneja productos, stock, promociones, ventas del local y online, y el gimnasio.

## Product Purpose

FAV es un local de indumentaria femenina que suma la venta online y unifica el stock del local y de la web. Vende entre 10 y 20 prendas por semana, con picos en los cambios de temporada y en diciembre.

Además es el Trabajo Práctico Integrador de Arquitectura de Software 2026: se muestra en vivo en la defensa y tiene que servirle al cliente.

## Positioning

El stock online que se ve es el real, y al comprar se reserva. La entrega se acuerda con el vendedor: se compra en un local, no en una plataforma.

## Operating Context

- **Recorrido:** inicio con catálogo, búsqueda y filtros → ficha → carrito → compra (Mercado Pago, hoy simulado, o transferencia) → resultado.
- **Otras pantallas:** registro, ingreso, "Mis compras", política de cambios y panel.
- **La defensa se muestra en computadora.** El diseño se piensa primero para web, sin romper la vista de celular que ya existe.
- **En la defensa** se apagan servicios a propósito: los avisos de falla son parte de lo que se muestra.

## Capabilities and Constraints

- React con Vite, sin framework de estilos: todo en `frontend/src/estilos.css` (ADR-017). Habla solo con el gateway, desde `src/api.js`.
- Un rediseño no cambia rutas, llamadas a la API, carrito, sesión ni reglas de negocio.
- **Estados que se conservan:** cargando, sin resultados, sin stock, stock no disponible, búsqueda no disponible, tienda no disponible, prenda despublicada y sesión vencida.
- **Límites:** 5 unidades por variante y 20 variantes por compra; más es venta por mayor y se trata directo con FAV.
- 13 categorías fijas. El color es texto libre y los talles mezclan letras, números y talle único.
- **No existen:** envíos, cuotas, 2x1, promociones bancarias, reseñas, favoritos ni newsletter. No se insinúan en la interfaz.
- **Pendiente con el cliente:** texto de la política de cambios y datos de contacto.

## Brand Commitments

- Nombre "FAV del universo" y logo actual (`frontend/public/logo.svg`).
- Colores del logo: azul petróleo, rojo y crema. El rojo no se lee sobre el azul.
- La idea del universo: planeta, órbita y estrellas.
- Textos en español rioplatense, con voseo, cortos y claros.

## Evidence on Hand

- **No hay fotos reales.** Las prendas sin foto muestran ilustraciones según la categoría y el nombre, pintadas del color de la variante (`frontend/src/componentes/ilustraciones.js`). El diseño tiene que verse bien con ellas.
- Productos, precios y promociones de demostración, inventados: `frontend/pruebas/datos-demo.mjs`.
- No hay testimonios, notas de prensa ni cifras de clientas. No se inventan.

## Product Principles

1. Se diseña primero para computadora y se adapta al celular.
2. La prenda, su precio y sus talles disponibles se entienden de un vistazo.
3. Comprar sin cuenta es tan directo como comprar con cuenta.
4. Cuando algo falla, se dice qué no anda y qué se puede seguir haciendo.
5. El panel prioriza la rapidez y la claridad sobre el efecto visual.

## Accessibility & Inclusion

El cliente no pidió una norma. Se conserva lo que ya hay: uso con teclado, foco visible, "Saltar al contenido", textos para lectores de pantalla y contraste legible.
