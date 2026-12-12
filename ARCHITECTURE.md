# nv1-lens — arquitectura

Un plugin que muestra los tokens de un período por squad, agent, model y session,
leyendo la base de OpenCode read-only para hacerlo. Su límite: no escribe, no
llama a un model y no sale de la máquina donde corre el host.

## Contexto

```mermaid
flowchart LR
  O[dueño] --> T[src/tui]
  T -->|rpc.report| H[host: router y RPC]
  H -->|dispatch| S[src/server]
  S -->|open read-only| D[(opencode.db)]
  H -->|Report| T
```

- **El host.** OpenCode 2 carga el paquete dos veces, en dos runtimes:
  `dist/tui.js` en la terminal y `dist/server.js` en el servicio. Rutea el comando
  y lleva el RPC entre las dos mitades.
- **La base.** `opencode.db`, el SQLite que escribe el host: sessions, projects y
  mensajes de asistente. La página la abre read-only y la cierra con el proceso.

## Módulos

| Módulo | Ruta | Responsabilidad (una línea) |
| --- | --- | --- |
| Contrato | `src/shared/contract.ts` | Los períodos, los scopes, los tipos del report y la definición del RPC. No calcula nada |
| Cómputo | `src/shared/compute.ts` | Sessions y steps a report: totales, squads, agents, models, proyectos, route, sessions más caras. Puro |
| Reglas | `src/shared/recommend.ts` | Como mucho cinco recomendaciones, la más fuerte primero |
| Ventana | `src/shared/window.ts` | El comienzo de un período |
| Formato | `src/shared/format.ts` | Números, porcentajes, duraciones, nombres ocultos |
| Entry del servidor | `src/server/index.ts` | Normaliza el input, registra `report`, traduce un fallo a un código del contrato |
| Servicio | `src/server/service.ts` | Abre la base una vez, resuelve el scope (proyecto o árbol de la session), carga y computa |
| Ruta de la base | `src/server/db.ts` | Dónde vive la base y si tiene las columnas que el loader lee |
| Driver | `src/server/driver.ts` | Un handle read-only: `bun:sqlite`, si no `node:sqlite` |
| Loader | `src/server/load.ts` | El SQL: sessions, steps de la ventana, resolución de proyecto |
| Entry de la terminal | `src/tui/index.tsx` | El route y el comando, cada registro fallando solo en un toast |
| Página | `src/tui/page.tsx` | El árbol reactivo que dibuja el report |
| Cliente | `src/tui/client.ts` | La llamada al RPC, el reintento de `rpc.unavailable`, la lectura del código de error |
| Vistas | `src/tui/view.ts` | Los helpers puros: período y scope, barras, nombres ocultos, cache hit, paleta |

## Dependencias

```text
src/shared/  ◄── src/server/
     ▲
     └────── src/tui/

server ──✗── tui
shared ──✗── server, tui
```

`shared` no importa de `server` ni de `tui`. Las dos mitades nunca se importan
entre sí: hablan por el RPC. Sólo `server` toca la base; sólo `tui` toca el
router, el tema y el toast. Una flecha contra esto es la violación, no la
excepción.

## Flujos principales

### Un report

```mermaid
sequenceDiagram
  participant U as dueño
  participant P as page.tsx
  participant C as client.ts
  participant H as host RPC
  participant I as server/index.ts
  participant S as service.ts
  participant L as load.ts
  participant X as compute.ts
  U->>P: /nv1-lens
  P->>C: report(period, scope, directory?, sessionId?)
  C->>H: rpc.report
  H->>I: handler(input)
  I->>S: report(period, scope, directory, sessionId)
  S->>S: abre una vez, chequea el schema, comienzo del período
  S->>L: loadSessions()
  S->>L: loadSteps(from, to, projectIds?, sessionIds?)
  S->>X: compute(sessions, steps, period, scope, project)
  X-->>S: Report
  S-->>I: Report
  I-->>C: Report
  C-->>P: Report
  P-->>U: la página, dibujada
```

Empieza en el comando y termina en la página. No queda estado: la base vive con
el proceso, y cada `r` vuelve a pedir el report.

### Un fallo que el usuario puede accionar

```mermaid
sequenceDiagram
  participant S as service.ts
  participant I as server/index.ts
  participant P as page.tsx
  S->>S: ServiceError("db_not_found" | "db_schema_changed")
  S-->>I: throw
  I->>I: context.error(code, message, {})
  I-->>P: error con un código
  P->>P: errorText(code)
```

El `data` vacío es obligatorio: sin él el host valida `undefined` contra el error
declarado y responde `rpc.internal`, que la página no sabe leer.

## Datos

| Qué | Dónde vive | Formato | Quién lo escribe |
| --- | --- | --- | --- |
| Sessions | `opencode.db`, tabla `session_v2` | `id`, `parent_id`, `fork_session_id`, `project_id`, `agent`, `title`, `time_created`, `time_updated` | El host, en cada session |
| Projects | `opencode.db`, tabla `project` | `id`, `worktree` | El host, al abrir un directorio |
| Steps de asistente | `opencode.db`, tabla `session_message` | `type = 'assistant'`, `data` JSON: `tokens`, `model`, `agent`, `time.created` | El host, en cada step |
| Report | La memoria del proceso | El tipo `Report` de `src/shared/contract.ts` | Nadie: la página no lo guarda |

`db.ts` chequea esas columnas en la primera apertura y nombra la primera que
falta. Un host que renombra una columna falla con una frase, no con ceros.

## Deuda estructural

| Deuda | Costo hoy | Qué la resolvería |
| --- | --- | --- |
| El schema del host está escrito en el código (`db.ts`, `load.ts`) | Un rename es un fallo detectado, no una migración | Nada: es el precio de leer la base; el chequeo lo hace explícito |
| El RPC no valida su salida | La página confía en el tipo | Un schema de salida real, o un consumidor externo |
| Cada llamada carga la ventana entera | `r` sobre 30 días recalcula todo | Un agregado por día en `src/server/` |
| La página no corre sin un host | `tsc`, los tests y el build son la única evidencia automática | Un render headless de `@opentui/core` |
