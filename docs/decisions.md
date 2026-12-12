# nv1-lens — diseño

La página responde una pregunta para el dueño de una instancia de OpenCode: qué
squad, agent y route se lleva los tokens, y qué hacer al respecto. Responde desde
lo que corrió, no desde lo que se declaró.

Este documento es la autoridad. Si una decisión no está acá, no está decidida.

## Objetivo

Una página que muestra, para un período, los tokens de cada squad, agent, model y
session, y el ruteo que los produjo. Sus cifras se contrastan con
`opencode stats`, funciona con cualquier conjunto de agents y no necesita
configuración.

## No objetivo

- Un inventario de agents declarados, un presupuesto o un precio.
- Un servicio: nada se hostea, nada se guarda, nada sale de la máquina.
- Un fork de la interfaz del host: es un plugin, con dos entry points.
- Un motor de recomendaciones con un preset adentro: cada regla es genérica.

## Decisiones

| Decisión | Valor | Razón |
| --- | --- | --- |
| Unidad | El step de asistente | Una session no se puede cortar por ventana; un step lleva tokens y un tiempo |
| Ventana | `24h` rodante; `7d` y `30d` desde la medianoche local del primer día | Paridad con `opencode stats`, figura por figura |
| Agrupación | El squad enraizado en su primario, por `parent_id` | Un prefijo de nombre miente en silencio cuando dos squads comparten un token |
| Fuente | `opencode.db`, abierta read-only | La API de sessions no trae steps ni el model de cada step |
| Cifras | Sólo de un campo provisto, y el texto dice qué miden | Un número sin su denominador es una mentira que el lector no puede detectar |
| Configuración | No se lee (`opencode.json`, `config.get`) | El host resuelve capas y defaults; lo declarado no es lo que corrió |
| Fork | Sólo los steps creados desde el fork | Un fork copia las filas del padre con su tiempo original |
| Step en curso | Cuenta como step y no suma tokens | Es lo que hace el comando, y dos reports seguidos no pueden discrepar por un step en vuelo |
| Proyecto | Toda id del worktree más largo que contiene el directorio | La base puede tener dos filas para la misma carpeta |
| Scope inicial | El proyecto de la session; `s` cicla `project`, `session` y `all` | Abrir en el total de la instancia responde una pregunta que el dueño no hizo y esconde su propio trabajo |
| Scope de session | La session raíz desde la que se abrió la página y todo lo que delegó | Es lo que costó esa session; contar sólo su propia session deja afuera la delegación que la explica |
| Empaquetado | Dos entry points y un contrato compartido, sin hooks ni estado | El host carga cada mitad en su runtime; una no debe tumbar la otra |
| Reglas | Genéricas, sin nombre de squad, agent o preset | El plugin sirve para cualquier conjunto de agents; un preset es dato |

## Forma de la página

| Decisión | Valor | Razón |
| --- | --- | --- |
| Orden | Resumen y recomendaciones antes que el detalle | La página promete "qué hacer al respecto"; una respuesta debajo de siete tablas no se lee |
| Squad anidado | El squad es la fila del total; el primario va como `· own` y los delegados cuelgan debajo | La relación agent→squad no se veía, y `sessions` significaba dos cosas en la misma columna |
| Proporción | Barra y porcentaje en una sola columna final | Eran la misma cifra dibujada dos veces |
| Route | Tres métricas con su etiqueta, no tres tablas | Tres headers de una fila, cada uno con otro significado, se leían como una tabla rota |
| Context | Nombra la session que mide (título y proyecto), `c` la recorre, y cierra con el total estimado | "Context" sin sujeto en una página con decenas de sesiones; sin la suma no se ve el denominador de cada share, y sin la tecla no hay forma de mirar otra session |
| By project | Tabla plana, sólo en `all projects`, sobre todas las sessions raíz | Agrupar el top 5 de `Largest sessions` haría filas que no suman; en un solo proyecto sería una fila al 100% |
| Alcance | Junto al selector de período | Es un control, no una cifra del período |
| Rótulo de rol | `· own` es texto fijo; el nombre de cada fila sale del dato | Ningún patrón de nomenclatura sostiene la agrupación |

Un agent delegado por dos squads aparece en los dos: la familia está enraizada
en su primario, no es una partición de agents.

## Alternativas descartadas

| Alternativa | Por qué no |
| --- | --- |
| Totales por session completa, rotulados "sessions active in the period" | Honesto con el denominador, pero responde otra pregunta y no se puede comparar con el comando |
| 168 h y 720 h rodantes para `7d` y `30d` | Se lee "siete días" y se compara "siete días menos parte del primero" |
| Agrupar por prefijo de nombre, leído de `opencode.json` | Partición silenciosa: dos squads que comparten un token caen en una fila y nada se ve mal |
| `client.session.list()` como fuente | Sin steps, sin model por step, sin paridad |
| `config.get` para un panel de agents declarados | El host resuelve diecisiete agents donde el usuario declaró diez; el panel leía "10 de 17", que es ruido |
| Deduplicar el fork por id de mensaje | El guard por `time_created` es un predicado en la consulta y no necesita una segunda pasada |
| Ignorar un step sin tokens | La página y el comando difieren exactamente por los steps en vuelo |
| La primera fila de `project` que coincide | El scope vuelve vacío en un proyecto con trabajo |
| Abrir siempre en todos los proyectos y dejar que el usuario cambie | La cifra más grande del período es la de otra cosa: se lee como si fuera propia |
| Un entry point que registra las dos mitades | Un fallo en una arrastra la otra, y las dos viven en runtimes distintos |
| Un conjunto de reglas por preset | Correcto para una configuración y equivocado para la siguiente |
| La fila del squad como el primario solo, con el total implícito en la suma del árbol | El total del squad deja de existir como número y no se puede comparar un squad con otro |
| Una sección `By agent` aparte | Repetía el total de cada agent sin decir a qué squad pertenecía; la relación ya está en el árbol |
| Rotular la fila propia `primary` | Un agent que se llame `primary` vuelve la fila ambigua |
| El scope de session como sólo esa session, sin sus delegadas | Deja afuera la delegación, que es la mayor parte de lo que la session gastó |
| Migrar el build a tsdown para sacar Babel | El JSX de Solid sólo lo compila `babel-preset-solid`: Oxc y Rolldown no tienen plugins de AST, y `solid-jsx-oxc` está en alpha. El build entero son 400 ms |

## Invariantes

1. Toda cifra sale de un campo de la base o del host; ninguna se estima ni se completa.
2. Ningún nombre de squad, agent o proyecto aparece en el código.
3. La base se abre read-only; la página no escribe y no manda nada a un model.
4. El scope de proyecto incluye toda id que comparte el worktree.
5. Las dos mitades comparten `src/shared/` y nunca se importan entre sí.
6. `7d` y `30d` empiezan en la medianoche local del primer día; `24h` es rodante.
7. Un fork no cuenta dos veces los steps creados antes de él.

## Riesgos aceptados

| Riesgo | Por qué se acepta | Qué lo dispara a revisión |
| --- | --- | --- |
| El schema del host cambia | Se detecta al abrir y falla con `db_schema_changed` y la columna faltante | Una tabla o columna renombrada en un minor |
| El RPC no valida su salida (`output: { type: "object" }`) | Las dos puntas del contrato son este paquete | Un consumidor que no sea esta página |
| La página no se verifica sin un host | No hay render headless disponible | Un fallo visual que se repita dos veces |
| No hay caché en el servidor | Rápido a los tamaños medidos, y mantiene el report honesto | Un report que tarde lo suficiente para estorbar |

## Preguntas abiertas

- El preset nv1 —reglas por squad— está fuera de alcance; si entra, es dato y no rama.
- La paridad con un minor futuro del host no está probada hasta que el chequeo de schema corra ahí.
