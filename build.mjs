import { readFile } from "node:fs/promises"
import { transformAsync } from "@babel/core"
import { build } from "esbuild"
import solid from "babel-preset-solid"
import ts from "@babel/preset-typescript"

// El compilador de Solid, como lo corre el host (@opentui/solid/scripts/solid-transform.js).
// El transform de JSX propio de esbuild lee cada prop y cada hijo una sola vez, así
// que `<Show when={signal()}>` y `prop={signal()}` nunca se actualizan; babel los
// envuelve en getters.
const solidTsx = {
  name: "solid-tsx",
  setup(build) {
    build.onLoad({ filter: /\.tsx$/ }, async (args) => {
      const result = await transformAsync(await readFile(args.path, "utf8"), {
        filename: args.path,
        configFile: false,
        babelrc: false,
        presets: [[solid, { moduleName: "@opentui/solid", generate: "universal" }], ts],
      })
      return { contents: result.code, loader: "js" }
    })
  },
}

const external = ["@opencode/plugin", "@opencode/client", "@opencode/schema", "@opentui/core", "@opentui/solid", "solid-js", "bun:sqlite", "node:sqlite", "effect"]
const common = { bundle: true, format: "esm", platform: "node", target: "esnext", external, logLevel: "info" }
await build({ ...common, entryPoints: ["src/server/index.ts"], outfile: "dist/server.js" })
await build({ ...common, entryPoints: ["src/tui/index.tsx"], outfile: "dist/tui.js", plugins: [solidTsx] })

// Guard: el bundle tiene que importar el runtime de Solid, no su JSX runtime (eso
// querría decir que el compilador no corrió) y nunca su propia copia de effect (el
// host rechaza un plugin que lo carga).
const tui = await readFile("dist/tui.js", "utf8")
const banned = ["@opentui/solid/jsx-runtime", "@opentui/solid/jsx-dev-runtime", "effect"]
const hit = banned.find((name) => new RegExp(`(?:from\\s*|import\\s*\\(?\\s*|require\\(\\s*)"${name}(?:/[^"]*)?"`).test(tui))
if (hit) {
  console.error(`dist/tui.js imports "${hit}"; it must import from "@opentui/solid" and "solid-js" only`)
  process.exit(1)
}
