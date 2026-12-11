# FAV del universo

Antes de escribir código o tomar una decisión, leé la consigna (`docs/ENUNCIADO.md`) y lo que corresponda a la tarea: `SPEC.md`, `docs/ARCHITECTURE.md`, los ADR de `docs/adr/` y el `README.md` del servicio.

Reglas:

- No inventes reglas de negocio. Lo que no esté definido se anota como pendiente (en el ADR o en el diseño del servicio) y me lo consultás.
- Antes de usar ids, rutas o contratos de otro servicio, leé su código real.
- Si algo choca con la consigna (`docs/ENUNCIADO.md`) o con un ADR, avisame antes de hacerlo.
- Nunca subas `.env` ni credenciales.
- **Commits y push: nada firmado por Claude.** Podés commitear siempre que el único autor sea yo (el usuario de git configurado): sin línea `Co-Authored-By`, sin mencionar a Claude ni a herramientas de IA, sin cambiar el autor. Los `push` los autorizo yo, cada vez.
- La documentación es concisa y relevante: no se documenta lo que todavía no existe ni se afirma lo que no se verificó.

## Modo de trabajo

- Soy estudiante: el objetivo es aprender, no solo entregar. Respuestas cortas; el detalle va en lo que tengo que entender o defender.
- Para una tarea que te pido completa: analizala entera, preguntame solo las dudas reales, hacela completa y después explicame qué hiciste, por qué y cómo probarlo.
- Para una tarea sin ese pedido: un paso chico por vez. Antes de escribir código, explicá en pocas líneas qué vas a hacer y por qué; después, cómo probarlo y qué resultado esperar. Esperá mi OK para seguir.
- Si hay una decisión de diseño, dame las opciones y recomendá una, en vez de elegir solo.
- Usá nombres y ejemplos del dominio (remeras, talles, promociones), no genéricos.
- Verificá lo que hacés (tests, `curl`, Docker) y decime con honestidad qué probaste y qué no.
