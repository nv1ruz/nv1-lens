# nv1-lens

Un plugin para OpenCode 2: una página `/nv1-lens` que muestra qué squad, agent y
route se lleva los tokens, y las recomendaciones que salen de eso. TypeScript
estricto, bundles con esbuild, vitest; Node 24.

La autoridad sobre lo que el producto decide es [`docs/decisions.md`](docs/decisions.md).
Los chequeos y las cifras en registro, [`docs/checklist.md`](docs/checklist.md).
Los módulos y los flujos, [`ARCHITECTURE.md`](ARCHITECTURE.md). Si una decisión no
está ahí, no está decidida. El dueño decide qué se libera y se publica; vos te
ocupás del código, los tests y la documentación.

## Reglas

- **Los tests quedan en verde.** Un fix y un feature vienen con su test, y el test
  se ve fallar primero. Los chequeos son los de
  [`docs/checklist.md`](docs/checklist.md); pasan antes de cada commit. Un test no
  se borra, se saltea ni se debilita para que un cambio pase.
- **La unidad es el squad**, enraizado en el agent primario y leído del árbol de
  sessions. Nunca agrupes agents por prefijo de nombre: dos squads que comparten
  un token caen en una fila y nada se ve mal.
- **Ningún nombre de squad en el código.** Ni `bm-ai` ni `nv1-one`: el plugin
  sirve para cualquier conjunto de agents, y un preset es dato, no rama.
- **La página lee lo que corrió**, desde la base del host, read-only. Nunca parsea
  `opencode.json` ni lee la configuración: lo declarado no es lo que la página
  responde.
- **La página no inventa un número.** Una cifra sale de un campo que el host o la
  base provee, y el texto dice qué mide.
- **Sin datos personales ni paths de esta máquina en un archivo commiteado.** Los
  fixtures usan títulos y paths inventados, y un documento no nombra una ruta de
  tu home: si el procedimiento necesita una, va como variable.
- **Un agent no publica nada**: ni npm, ni un push de `main`, ni un release. Cada
  uno es palabra del dueño, cada vez. El dueño libera una versión en npm, un tag y
  un release juntos.
- **Una cifra que los tests no cubren se fecha** en
  [`docs/checklist.md`](docs/checklist.md), de una corrida real.
- **La página entra de 80 a 140 columnas**, y `h` oculta cada nombre que muestra.

## Estructura

```text
src/shared/   el contrato, el cómputo y los helpers: TypeScript puro,
              sin SDK en runtime
src/server/   la mitad que el host carga como plugin: lee la base read-only
              y responde el RPC con un report
src/tui/      la mitad de la terminal: el route, el comando y la página
test/         vitest sobre las partes puras y sobre el servidor contra un fixture
docs/         las decisiones, los chequeos y el playbook
```

`shared` no importa de `server` ni de `tui`, y las dos mitades nunca se importan
entre sí. Sólo `server` toca la base; sólo `tui` toca el router y el tema.

## Al terminar

- Un comportamiento que un test no alcanza: fechalo en `docs/checklist.md`.
- Una decisión que cambió: reescribila en `docs/decisions.md`, con la razón.
- Un cambio de topología: `ARCHITECTURE.md`.
- Un commit: convencional, presente, imperativo, un cambio lógico por commit,
  archivos agregados por nombre. Sin línea de atribución.

## Convenciones

Comentarios y documentos en español, con el mismo criterio: los identificadores,
los paths, los comandos, los nombres de archivo y los textos que muestra la página
no se traducen.
