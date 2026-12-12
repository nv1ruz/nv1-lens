# Playbook

Una entrada por síntoma. Llegás acá sabiendo qué viste, no qué módulo falló. Si el
sistema anda y estás leyendo esto, estás en el archivo equivocado: arrancá en
[`checklist.md`](checklist.md).

## La página no abre

> Severidad: alta · Objetivo: 2 min

**Disparador.** Elegir "Usage stats" en la paleta, o escribir `/nv1-lens`, no hace
nada; o aparece un toast que dice que la página no se pudo registrar.

**Impacto.** Falta la página; el resto de la terminal anda.

**Decisión rápida.**

| Si | Entonces |
| --- | --- |
| El toast nombra la página | Falló el route; el comando puede andar igual. Seguí los pasos |
| No hay toast y no pasa nada | No cargó la mitad de la terminal. Seguí los pasos |
| Andaba hace un minuto | Un update de plugin cambió el cache bajo una terminal corriendo. Reiniciá |

**Pasos.**

1. `opencode plugin update`
2. Reiniciá la terminal. Las dos mitades cargan al arrancar; no hay hot reload.
3. Mirá el log del servicio por `loading plugin … dist/server.js`. Si falta esa
   línea, es la entrada siguiente de este archivo.

**Verificación.** `/nv1-lens` abre y el encabezado muestra cifras.

**Rollback.**

```bash
opencode plugin remove <specifier>
```

No queda nada: la página no guarda nada.

**Qué no hacer.** No edites la copia instalada en el cache. `plugin update` la
pisa, y la sesión siguiente depura lo mismo otra vez.

## La página dice que no llega al server plugin

> Severidad: alta · Objetivo: 2 min

**Disparador.** La página dibuja su marco y la frase sobre el server plugin, o
muestra `rpc_unavailable`.

**Impacto.** Ninguna cifra; la página es un cascarón.

**Decisión rápida.**

| Si | Entonces |
| --- | --- |
| Pasa justo después de un reinicio | La terminal llegó primero. Reintenta una vez a los 300 ms; recargá la página |
| Pasa siempre | El server no está cargando. Seguí los pasos |
| Empezó después de un cambio | El cambio rompió `dist/server.js`. Rebuild, después update |

**Pasos.**

1. Confirmá que `package.json` mapea `"."` a `dist/server.js` y `"./tui"` a
   `dist/tui.js`, y que los dos existen en la copia instalada.
2. `npm run build`, después `opencode plugin update`.
3. Si el server tira un error, está en el log del servicio, no en la página.

**Verificación.** La página dibuja cifras, y el encabezado nombra el alcance
(`project` o `all projects`).

**Rollback.** `opencode plugin remove <specifier>`; reiniciá.

**Qué no hacer.** No agregues un loop de reintentos en el cliente. Un reintento
cubre la carrera de carga; un loop esconde un server que nunca va a contestar.

## Una instalación desde git falla dentro de OpenCode

> Severidad: media · Objetivo: 10 min

**Disparador.** `opencode plugin add "git+file://…"` resuelve, y el plugin no
carga.

**Impacto.** No podés probar un cambio dentro del host; el paquete publicado no
se toca.

**Decisión rápida.**

| Si | Entonces |
| --- | --- |
| `package.json` declara `build` o `prepare` | Esa es la causa. Seguí los pasos |
| `dist/` no está commiteado en la copia | Esa es la causa. Seguí los pasos |
| Ninguna de las dos | El fallo está en otro lado; leé el log del servicio |

**Pasos.**

```bash
git clone file://$PWD /tmp/nv1-lens-try && cd /tmp/nv1-lens-try
npm install && npm run build
node -e 'const fs=require("fs");const p=JSON.parse(fs.readFileSync("package.json"));for(const k of ["build","prepare","prepublishOnly"])delete p.scripts[k];fs.writeFileSync("package.json",JSON.stringify(p,null,2)+"\n")'
git add --force dist package.json && git commit -m "try"
opencode plugin add "git+file:///tmp/nv1-lens-try"
```

El host instala sin devDependencies y corre igual los scripts de ciclo de vida, así
que el build no puede pasar ahí y `dist` tiene que viajar commiteado. Reiniciá
OpenCode después.

**Verificación.** El log del servicio muestra `loading plugin … dist/server.js`, y
`/nv1-lens` abre.

**Rollback.**

```bash
opencode plugin remove "git+file:///tmp/nv1-lens-try"
rm -rf /tmp/nv1-lens-try
```

**Qué no hacer.** No saques `build` y `prepare` del `package.json` del repo para
que la instalación funcione. Son lo que publica un paquete que anda; la copia es
lo descartable.

**Si el host contesta "no server, GUI, or TUI entrypoint".** El paquete se
instaló sin `dist`. `npm pack --dry-run` en la copia lista qué entra: si falta
`dist`, una copia que traiga un `.gitignore` con `dist/` lo está excluyendo,
aunque `files` lo nombre. Y `plugin add` reusa su slot de cache, así que después
de una instalación fallida hay que borrar ese slot antes de reintentar.

## Una sonda toca el servicio real

> Severidad: crítica · Objetivo: 5 min

**Disparador.** Estás por correr un comando de `opencode` para averiguar qué hace
el host, y la máquina es la del dueño.

**Impacto.** Un CLI sin estado propio apunta al managed service por defecto —el
real del dueño— y puede leer o perturbar sessions vivas.

**Decisión rápida.**

| Si | Entonces |
| --- | --- |
| La sonda sólo lee y alcanza una copia | Aislá primero, después sondeá |
| La sonda escribe o configura | Aislá primero, siempre |
| Ya la corriste | Pará, y antes que nada mirá a qué servicio apuntó el comando |

**Pasos.**

```bash
export HOME=/tmp/opencode/probe-home
export XDG_DATA_HOME=/tmp/opencode/probe-data
HOME=/tmp/opencode/probe-home opencode service set port 49399
```

1. Fijá el puerto **antes** de cualquier otro comando: sin eso el CLI aislado
   apunta al puerto por defecto.
2. Encontrá un servicio por su puerto o su archivo de estado, nunca por un patrón
   sobre las líneas de comando — el patrón también matchea el real.
3. Tomá la respuesta y borrá los directorios.

**Verificación.** El servicio de la sonda escucha en 49399 y la lista de sessions
del dueño no cambió.

**Rollback.**

```bash
rm -rf /tmp/opencode/probe-home /tmp/opencode/probe-data
```

**Qué registrar.** Qué servicio contestó, y la forma de la respuesta, en
[`checklist.md`](checklist.md) bajo "Lo que se comprobó del host".

**Qué no hacer.** No confíes en `pgrep` ni en un patrón de `ps` para saber cuál
servicio es el tuyo. Esta entrada existe porque una sonda estuvo cerca de hacer
exactamente eso el 2026-12-08.

## Las cifras no coinciden con `opencode stats`

> Severidad: media · Objetivo: 15 min

**Disparador.** Sessions, steps o tokens no coinciden con el comando.

**Impacto.** La página no se confía; un release espera.

**Decisión rápida.**

| Si | Entonces |
| --- | --- |
| El período es `24h` | Compará a `7d` o `30d`: esos son días calendario, la ventana que usa el comando |
| La diferencia es un step | Un step terminó entre las dos llamadas. Medí de nuevo, juntas |
| La diferencia es mayor, con scope de proyecto | Revisá el worktree y las id de proyecto |
| La diferencia es mayor, con todos los proyectos | Revisá el guard del fork |

**Pasos.**

1. Corré los dos en el mismo momento:

```bash
opencode stats --days 7 --json | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d["range"], d["tokens"])'
```

2. Compará con el mismo período en la página, y con la tabla de "Última medición"
   en [`checklist.md`](checklist.md).
3. Con scope de proyecto, confirmá que el directorio está dentro de un worktree
   que la base conoce, y que el proyecto tiene más de una id.
4. Si la brecha sigue siendo mayor a un step, los dos lugares donde mirar son el
   guard del fork y las id de proyecto en `src/server/load.ts`; los dos tienen
   test.

**Verificación.** Las cuatro cifras coinciden dentro de un step, o la diferencia
queda escrita con su causa.

**Rollback.** Ninguno: no se escribió nada.

**Qué no hacer.** No "arregles" la página para que coincida con el comando
cambiando la unidad o la ventana. La unidad y la ventana son decisiones; si una
está mal, es un cambio en [`decisions.md`](decisions.md), no un parche.
