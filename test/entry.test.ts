import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, expect, it } from "vitest"
import entry from "../src/server/index"
import { createFixtureDb } from "./fixture-db"

// setup con un contexto que captura los handlers registrados; el contexto de la
// llamada registra cada error que recibe.
const handlers: Record<string, (input: unknown, context: unknown) => Promise<unknown>> = {}
await entry.setup({ rpc: { register: async (_d: unknown, h: typeof handlers) => Object.assign(handlers, h) } } as never)

const errors: { code: string; message: string; data: unknown }[] = []
const context = { error(code: string, message: string, data: unknown) { errors.push({ code, message, data }) } }
const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

// Primero, antes de cualquier apertura exitosa: el servicio conserva la base que
// abrió, así que una base faltante tiene que ser lo primero que ve.
it("answers db_not_found from the report handler without a database", async () => {
  const previous = process.env.OPENCODE_DB
  process.env.OPENCODE_DB = "/nonexistent/nv1-lens-entry.db"
  errors.length = 0
  try {
    await handlers.report({ period: "7d", scope: "all" }, context)
  } finally {
    if (previous === undefined) delete process.env.OPENCODE_DB
    else process.env.OPENCODE_DB = previous
  }
  expect(errors).toEqual([{ code: "db_not_found", message: "OpenCode database not found: set OPENCODE_DB", data: {} }])
})

it("answers the report for a period and a scope", async () => {
  const dir = mkdtempSync(join(tmpdir(), "nv1-lens-"))
  dirs.push(dir)
  const path = join(dir, "opencode.db")
  createFixtureDb(path, Date.now())
  const previous = process.env.OPENCODE_DB
  process.env.OPENCODE_DB = path
  try {
    const report = (await handlers.report({ period: "24h", scope: "all" }, context)) as { totals: { steps: number; subagents: number } }
    // El handler corre con el reloj real, así que la fila en el extremo exclusivo
    // del fixture puede caer adentro por unos milisegundos; la ventana en sí queda
    // fija en service.test con un reloj fijo.
    expect(report.totals.steps).toBeGreaterThanOrEqual(6)
    expect(report.totals.subagents).toBe(2)
  } finally {
    if (previous === undefined) delete process.env.OPENCODE_DB
    else process.env.OPENCODE_DB = previous
  }
})
