# ADR-022 · Despliegue en la nube

| | |
|---|---|
| **Estado** | Aceptada · desplegada desde el 09/11/2026; este ADR la registra el 10/12/2026 |
| **Fecha** | 10/12/2026 |
| **Decisión de la consigna** | Adicional |
| **Relacionadas** | [ADR-012](ADR-012-balanceo.md) (gateway), [ADR-013](ADR-013-capacidad-y-costos.md) (tamaño y costo), [ADR-016](ADR-016-validacion-del-token-en-el-gateway.md) (encabezados de identidad), [ADR-005](ADR-005-comunicacion.md) (límite por IP) |

## Contexto

La consigna pide la capacidad propia **desplegada en la nube, con URL pública**: los grupos de proveedores y del gimnasio la usan. En local, todo corre con un solo Docker Compose. Sin carga, el sistema usa 3,7 GB de memoria (ADR-013).

## Criterios

1. Una URL pública con HTTPS que no cambie.
2. Que en la nube corra lo mismo que se prueba en local.
3. Que desde internet solo se llegue a lo público. Los servicios confían en los encabezados `X-User-*`, así que sus puertos no pueden quedar abiertos.
4. Que el costo entre en el crédito de estudiante y que lo pueda operar el equipo.

## Decisión

**Una VM de Azure con el mismo Docker Compose de local, y Caddy adelante.**

| Qué | Cómo | Por qué |
|---|---|---|
| Proveedor | Azure, región Chile Central | Crédito gratis de Azure for Students; es la región más cercana |
| Máquina | Una VM Linux B2as v2 (2 vCPU, 8 GB), USD 83,66 por mes | La más barata con memoria suficiente (ADR-013) |
| Orquestación | `docker-compose.yml` más [`docker-compose.cloud.yml`](../../docker-compose.cloud.yml), que solo cambia lo necesario | Es lo mismo que en local |
| Entrada | Caddy, único con puertos abiertos (80 y 443) | Pide y renueva solo el certificado de Let's Encrypt. Le pasa todo al gateway, salvo la página de pago del simulador |
| Paneles | Grafana, Mailpit, Prometheus, Alertmanager y Elasticsearch en `127.0.0.1`, por túnel SSH | No quedan expuestos a internet |
| IP del cliente | El gateway solo le cree el `X-Forwarded-For` a Caddy | Que nadie pueda saltarse el límite por IP cambiando ese encabezado |
| Secretos | `.env` en la VM, sin valores por defecto: si falta uno, no arranca | No se suben al repositorio |
| Firewall | Solo 22, 80 y 443 | Segunda capa: lo que protege de verdad es que el Compose no publique puertos |

Paso a paso: [`desplegar/README.md`](../../desplegar/README.md).

## Alternativas consideradas

| Alternativa | Por qué no |
|---|---|
| **Azure Container Apps** | Habría que reescribir el Compose y llevar las bases, RabbitMQ y Elasticsearch a otros servicios. En la nube correría algo distinto de lo que se prueba en local |
| **Kubernetes (AKS)** | Suma mucha operación sin una necesidad con este volumen. La consigna lo deja como opcional |
| **Varias VMs** | No hay carga que lo pida. Si hiciera falta, primero se agranda la VM (ADR-013) |
| **HTTPS en el gateway nginx, con certbot** | Habría que renovar el certificado a mano o con una tarea programada. Caddy lo hace solo, y el gateway queda igual que en local |

## Consecuencias

**Positivas**

- Lo desplegado es lo que se prueba en local.
- Una sola puerta de entrada, con HTTPS y sin mantenimiento.
- Costo conocido. Desasignada, la VM no cobra el cómputo.

**Negativas aceptadas**

- **Punto único de falla:** si se cae la VM, Caddy o el gateway, no entra nadie (ARCHITECTURE §16).
- **Escalar es agrandar la VM,** con un reinicio de por medio.
- **Desplegar es manual:** `git pull` y `docker compose up -d --build` en la VM.
- **Las contraseñas quedan fijas al crear cada base:** cambiarlas en `.env` después rompe la conexión.

## Pendientes

- **[?]** Respaldo de las bases (ADR-003).
- **[?]** Destino real de las alertas: hoy van a Mailpit (ADR-011).
- URL y clave reales del gimnasio: hasta tenerlas, se usa el simulador (ADR-018).
- La capacidad se midió en una notebook, no en la VM (ADR-013).

## Validación

- `desplegar/verificar.sh`, corrido desde afuera de la VM, terminó en `RESULTADO: todo OK` (fecha **[?]**). Comprueba el HTTPS, las claves de los grupos, un pedido con idempotencia, las rutas y que los puertos internos estén cerrados.
- URL: https://fav-ucc.chilecentral.cloudapp.azure.com
