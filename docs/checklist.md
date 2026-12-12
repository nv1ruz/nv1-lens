# Verificación

Lo que la página promete, en casos que corren. Cada caso nombra el test que lo
ejecuta; el total sale de la salida de los tests y no se escribe acá. Las cifras
son corridas fechadas contra un host real, porque la página no corre sin uno.

Contrato: [`decisions.md`](decisions.md).

## 1. Un step en curso cuenta como step y no suma tokens

- **Dado** una session con dos steps de asistente en la ventana, el segundo
  todavía sin `tokens`,
- **cuando** se carga la ventana,
- **entonces** vuelven dos steps y los tokens son los del primero.
- `test/load.test.ts`

## 2. Un fork no cuenta la historia de su padre

- **Dado** una session forkeada en T, y un step del padre creado antes de T,
- **cuando** la ventana contiene a los dos,
- **entonces** sólo cuenta el step creado en T o después.
- `test/load.test.ts`

## 3. El scope de proyecto incluye toda id de su worktree

- **Dado** dos filas de `project` con el mismo worktree, y la session bajo la
  segunda,
- **cuando** el report pide el proyecto de ese directorio,
- **entonces** las dos ids filtran la consulta y la session aparece en las cifras.
- `test/load.test.ts`, `test/service.test.ts`

## 4. El squad se enraiza en su primario

- **Dado** un árbol donde el primario delega en dos agents y uno de ellos vuelve a
  delegar,
- **cuando** se computa el report,
- **entonces** una sola familia lleva al primario, a los dos hijos y los tokens de
  ambos.
- `test/compute.test.ts`

## 5. El route cuenta sessions con hijos, no sessions

- **Dado** sessions con al menos un hijo y sessions sin ninguno,
- **cuando** se computa el report,
- **entonces** `delegated` cuenta las primeras, `inline` las segundas, y el child
  share son los tokens de los hijos sobre el total.
- `test/compute.test.ts`

## 6. `7d` empieza en la medianoche local del primer día

- **Dado** un report a cualquier hora de un día, con período `7d`,
- **cuando** se computa el comienzo del período,
- **entonces** es la medianoche local de seis días antes.
- `test/window.test.ts`

## 7. Un hijo cuyo padre falta igual cuenta

- **Dado** un step cuya session tiene un `parent_id` que no está en la base,
- **cuando** se computa el report,
- **entonces** el step cuenta en su propia session y `orphanChildren` lo reporta.
- `test/compute.test.ts`

## 8. Un ciclo en la cadena de padres termina

- **Dado** sessions cuyo `parent_id` cierra un ciclo,
- **cuando** se computa el report,
- **entonces** la caminata se detiene en el primer miembro que vuelve a encontrar
  y el report vuelve.
- `test/compute.test.ts`

## 9. Sin base, `db_not_found`

- **Dado** `OPENCODE_DB` apuntando a un archivo que no existe,
- **cuando** se llama al handler del report,
- **entonces** el host recibe el código `db_not_found` con `data` vacío.
- `test/entry.test.ts`

## 10. Un scope de proyecto desconocido responde ceros

- **Dado** un directorio que ningún worktree contiene,
- **cuando** el report pide el scope de proyecto,
- **entonces** el report queda en cero y el proyecto en null, sin error.
- `test/service.test.ts`

## 11. Las recomendaciones disparan en orden, como mucho cinco

- **Dado** un período con un child share arriba del 40 %, más de tres hijos por
  session delegada y sessions de más de un día,
- **cuando** se computa el report,
- **entonces** las reglas que disparan vienen de la más fuerte a la más débil, y
  nunca son más de cinco.
- `test/recommend.test.ts`

## 12. El cache hit es cache read sobre el prompt

- **Dado** tokens con `input: 75` y `cacheRead: 25`,
- **cuando** se computa el hit,
- **entonces** es 25 %.
- `test/view.test.ts`

## 13. El scope de session cuenta la session raíz y sus delegadas

- **Dado** una session raíz con una delegada y una forkeada,
- **cuando** el report pide el scope de session desde cualquiera de las tres,
- **entonces** vuelven los steps de las tres y una sola session raíz.
- `test/service.test.ts`

## 14. Un proyecto suma todas sus conversaciones

- **Dado** tres conversaciones en dos proyectos, dos en uno y una en el otro,
- **cuando** se computa el report,
- **entonces** el proyecto con dos conversaciones lleva la suma de las dos, y las
  filas de proyecto suman el total del período.
- `test/compute.test.ts`

## No ejecutables

| Criterio | Cómo se revisa | Quién |
| --- | --- | --- |
| La página abre y están todas las secciones | una corrida en OpenCode, la lista de "En una máquina real" | el dueño |
| Las cifras entran en 80 columnas y un nombre largo se corta | una terminal de 80 columnas | el dueño |
| `h` oculta los títulos de sessions y los nombres de proyecto, y `h` de nuevo los muestra | una corrida | el dueño |
| Un nombre conserva su color entre tablas y períodos, y se lee en los dos temas | una corrida en cada tema | el dueño |
| Los buckets de context suman el total estimado de la session | una corrida, una session | el dueño |

## Comandos

```sh
npm install                                  # la primera vez, Node 24
npm run check && npm test && npm run build
```

## Umbrales

| Métrica | Umbral | Dónde se mide |
| --- | --- | --- |
| Paridad con `opencode stats`: sessions, subagents, steps, tokens | Una diferencia arriba del 0,5 %, o más de un step | Una corrida a `7d` o `30d`, las dos llamadas en el mismo momento |
| Contraste de un nombre sobre el fondo | ≥ 3:1 | `shadeOf`, los dos temas |
| Nombres ocultos con `h` | Ninguno visible | Una corrida a 80 columnas |

## Última medición

Siete días calendario, 2026-12-12 a las 16:12:

| | lens | `opencode stats --days 7` |
| --- | --- | --- |
| sessions | 45 | 45 |
| subagents | 86 | 86 |
| steps | 15 779 | 15 780 |
| tokens | 3 698 944 558 | 3 699 303 130 |

Un step terminó entre las dos llamadas; su cache read es toda la diferencia.

## Lo que se comprobó del host

Observaciones fechadas de las que depende una cifra. Un host que contradice
alguna es un defecto de la página, no una verdad nueva.

- **La lista de sessions cubre el período** (2026-12-12): una página con todas,
  sin honrar el límite y sin cursor de vuelta.
- **La lista resuelta de agents es más ancha que la configuración** (2026-12-12):
  los declarados más siete built-ins. Por eso la página cuenta steps y no agents
  declarados.
- **El context usage viene por bucket** (2026-12-12):
  `experimental.session.contextUsage` devuelve `estimatedTotal`, `window.limit` y
  `buckets[]` con `id` y `tokens`. No hace falta ni hook ni estado guardado.

## En una máquina real

Lo corre el dueño, en su OpenCode. Son los casos de arriba que ningún test
alcanza.

- [ ] `/nv1-lens` abre la página: el resumen (tokens, sessions, subagent
      sessions, steps, cached), el alcance y el selector de período, "What to do",
      "By squad" con el primario (`· own`) y sus delegados anidados, "By project"
      sólo en todos los proyectos, "By model",
      "Route" en tres métricas, "Largest sessions", "Context — <título de la
      session> · <proyecto>" con su total; `Esc` vuelve. — fecha, observación:
- [ ] En "By squad", las filas anidadas suman la fila del squad en sessions, steps
      y tokens. — fecha, observación:
- [ ] Izquierda y derecha cambian el período y todas las cifras cambian con él. —
      fecha, observación:
- [ ] Al abrir, el alcance es el proyecto de la session; `s` cicla por este
      proyecto, esta session y todos los proyectos, y el encabezado dice cuál. —
      fecha, observación:
- [ ] Con el alcance en "this session", la página agrupa una sola session y
      las cifras son las de la session desde la que se abrió, con sus delegadas. —
      fecha, observación:
- [ ] `c` cambia la session que mide Context, el título de la sección la nombra y
      los buckets cambian con ella. — fecha, observación:
- [ ] `h` oculta los títulos de sessions y los nombres de proyecto; `h` de nuevo
      los muestra. — fecha, observación:
- [ ] `r` recalcula y las cifras avanzan. — fecha, observación:
- [ ] Desde adentro de una session, abrir la página y apretar `Esc`: caés en esa
      session, no en home. — fecha, observación:
- [ ] Una terminal de 80 columnas conserva todas las cifras; un nombre de agent
      largo se corta y las cifras se quedan en su lugar. — fecha, observación:
- [ ] "Context" nombra la session más cara del período, y los buckets del host
      suman su total estimado. — fecha, observación:
