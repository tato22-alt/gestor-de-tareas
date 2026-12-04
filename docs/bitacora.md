# Bitácora

Registro de qué se hizo, qué se decidió y dónde quedó el asistente. Lo más nuevo va arriba. Para el detalle: [constitución](constitucion.md), [spec](spec.md), [plan](plan.md) y [tareas](tasks.md).

## Dónde estamos (04/12/2026)

**Todo el código de P1 está escrito.** Nunca corrió con Groq, Telegram ni Cloudflare de verdad: las pruebas usan esos servicios simulados. Lo que falta es de Tato, no de código: crear las cuentas y conseguir audios.

- **Hecho:** T1 a T13, con T5 confirmada contra Groq real (12 de 12 escenarios). Recepción, fechas, interpretación con IA, correcciones, avisos, resumen, reintentos, panel de Tato, limpieza a 90 días y backup semanal.
- **Verificado:** 74 pruebas pasan y los tipos compilan. La prueba contra Groq real se saltea porque no hay clave.
- **Falta (con cuentas):** T6, probar la transcripción; T14, la puesta en marcha; T15, la prueba con audios reales de papá.

### Para retomar, en este orden

1. ~~**Groq:** cuenta, clave y escenarios.~~ Hecho el 04/12. Para repetir la prueba: `npm run escenarios` con `GROQ_API_KEY` puesta.
2. **Audios de prueba:** grabar 5 o más, imitando a papá, con cosas del taller, del Concejo y personales (T6).
3. **Telegram:** crear el bot con @BotFather y guardar el token.
4. **Cloudflare:** crear la cuenta y, con eso, hacer la puesta en marcha (T14): base D1, secretos, deploy, webhook y cargar los ids de Telegram de papá y de Tato.
5. **Papá:** instalarle Telegram, iniciar el chat con el bot, fijarlo arriba y activar las notificaciones con sonido.
6. **Audios reales (A10):** que papá mande 5 a 10 audios como se los mandaría a una secretaria. Es la prueba de aceptación de P1 (T15).

### Antes de retomar, revisar

Pasó un mes: hay cosas que pueden haber cambiado.

- **Modelo de Groq:** `llama-3.3-70b-versatile` se dio de baja el 16/08/2026; desde el 04/12 está configurado `openai/gpt-oss-120b`, el reemplazo que recomienda Groq. Confirmado: 12 de 12 escenarios.
- **Capas gratuitas:** confirmar que Groq y Cloudflare siguen siendo gratis con los mismos límites.
- **WhatsApp:** el cobro de todos los mensajes desde el 1/10/2026 salió de blogs, no de Meta. Si Meta lo desmiente o aparece un cupo gratis confirmado, vale la pena reconsiderar el canal antes de instalarle Telegram a papá.

## Decisiones tomadas

| Fecha | Decisión | Por qué |
|---|---|---|
| 27/10 | Asistente por chat al que papá le manda audios; Tato revisa desde un panel | Pedido original: sacarle de encima la información sin que aprenda nada nuevo. |
| 27/10 | Ocho principios en la [constitución](constitucion.md) | Que ninguna función rompa la confianza: nada se guarda sin confirmarlo y nunca le escribe a terceros. |
| 28/10 | Ámbitos Concejo, taller y personal; **el taller es lo que más pesa** | Respuesta a A1. Ordena P2 (primero lo que sirve al taller) y pone H15 primera en P3. |
| 28/10 | Avisos solo en el chat, sin calendario | Papá no usa calendario y tiene Android (A3). |
| 28/10 | Respuestas en texto, cortas, una línea por ítem | Papá prefiere leer, "sin vueltas" (A5). |
| 28/10 | Tato es el único delegado | A6. |
| 28/10 | Resumen a las 7:30, de lunes a viernes; silencio si no hay nada | A4. |
| 28/10 | "A la mañana" 9:00, "a la tarde" 17:00, "a la noche" 21:00; eventos avisan 1 h antes | A9. |
| 28/10 | Audios originales: 90 días después de cerrado el ítem | A8. |
| 28/10 | La app del taller (en desarrollo por Tato, en Supabase) reemplaza al Excel; H15 escribirá ahí | A11. |
| 28/10 | **Costo cero** | A7: "lo mínimo posible", y después "no gastar plata". |
| 28/10 | **Canal: Telegram en vez de WhatsApp** (cambio en la constitución) | WhatsApp oficial cobraría cada mensaje (~USD 24/mes, según blogs) y las vías no oficiales violan el principio 7. |
| 28/10 | **Stack: Cloudflare Workers + D1, Groq (Whisper y un modelo abierto)** | Gratis y sin tarjeta. Supabase quedó afuera porque los dos proyectos gratis ya están ocupados. |
| 28/10 | No se copian los audios: se guarda la referencia de Telegram | Guardarlos en Cloudflare R2 pide tarjeta. |
| 29/10 | Lo que tiene solo día va en el resumen; los fines de semana avisa a las 9:00 | Definido en la implementación para no avisar dos veces. Se puede cambiar. |
| 29/10 | El ámbito se marca en cada línea del resumen, no se agrupa | Más simple; el spec se ajustó. |
| 04/12 | Al panel se entra escribiéndole "panel" al bot: llega un link de un solo uso que abre una sesión de 12 h | Sin contraseñas que recordar; el botón "Entrar" evita que la vista previa de Telegram gaste el link. |
| 04/12 | Backup: los lunes a las 8:00, un CSV por Telegram a Tato | Sin servicios extra ni costo; se abre en Excel. |
| 04/12 | Modelo de Groq: `openai/gpt-oss-120b` | El anterior fue dado de baja; es el reemplazo que indica Groq. |

## Registro

### 04/12 — Panel, limpieza y backup (T12 y T13)

- Panel de Tato: escribir "panel" al bot, abrir el link y tocar "Entrar". Lista los ítems, permite corregirlos y bajar un CSV para Excel.
- A los 90 días de cerrado un ítem se borra la referencia al audio; la transcripción queda.
- Los lunes a las 8:00 Tato recibe un CSV con todo lo cargado.
- Se cambió el modelo de Groq porque el anterior ya no existe.
- Primera corrida contra Groq real: 10 de 12. Perdía plazos como "a fin de mes" (se arregló pasándole el fin de mes y una regla de no perder plazos) y el límite gratis de 8000 tokens por minuto cortaba la prueba (ahora espera y reintenta). Segunda corrida: 12 de 12.

### 29/10 — Núcleo de P1 (T5 a T11)

- Transcripción con Groq Whisper e interpretación con un modelo de Groq que devuelve JSON. El código valida todo lo que propone el modelo, sobre todo las fechas.
- Capturar, corregir citando, "borrá eso", "lo de X ya está" (con pregunta si hay varios), preguntas ante fechas dudosas y aviso de choques.
- Cron cada minuto: reintentos con aviso de demora, avisos y resumen.
- Cambios y respuesta en una sola transacción, para no duplicar ítems al reintentar.
- Prueba de 12 escenarios del spec contra Groq real, que se saltea sin clave.

### 28/10 — Costo cero y primeras tareas (T1 a T4)

- Tato pidió no gastar plata y avisó que no hay lugar en Supabase. Se pasó a Telegram, Cloudflare y Groq, y se anotó el cambio en la constitución.
- Plan v0.2 y lista de 15 tareas para P1.
- Esqueleto del proyecto, esquema de base de datos, fechas en hora argentina y recepción de mensajes con lista blanca.

### 28/10 — Clarify y primer plan

- Respuestas a A1 a A11 incorporadas al spec (v0.2 a v0.4).
- Primer plan con WhatsApp Cloud API, Groq, Claude Haiku y Supabase, a unos USD 3,50/mes. Quedó reemplazado el mismo día por el de costo cero.

### 27/10 — Spec inicial

- Spec v0.1 del asistente, con historias P1 a P3, requisitos, criterios de éxito y preguntas abiertas A1 a A10.

## Preguntas abiertas

- **A10:** los audios reales de papá. Es lo único que frena cerrar P1.
