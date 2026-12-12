// El servicio detrás del RPC: abre la base una vez en la primera llamada, carga
// los steps del período, computa y responde. Cada fallo que el usuario puede
// accionar es un ServiceError con un código del contrato.
import { PERIOD_MS, type ErrorCode, type Period, type Report, type Scope } from "../shared/contract"
import { compute, rootOf } from "../shared/compute"
import { checkSchema, resolveDbPath } from "./db"
import { openReadonly, type Db } from "./driver"
import { loadSessions, loadSteps, resolveProject, resolveProjectBySession } from "./load"
import { periodStart } from "../shared/window"

/** Un fallo con un código del contrato: lo único que la página sabe mostrar. */
export class ServiceError extends Error {
  readonly code: ErrorCode
  constructor(code: ErrorCode, message: string) {
    super(message)
    this.code = code
  }
}

export type Service = {
  report(period: Period, scope: Scope, directory?: string, sessionId?: string): Promise<Report>
}

// `env` reemplaza process.env (los tests pasan la ruta de un fixture), `now` es el
// momento del report, `open` reemplaza al driver.
export type ServiceDeps = {
  env?: Record<string, string | undefined>
  now?: () => number
  open?: (path: string) => Promise<Db>
}

/** El servicio detrás del RPC, con la base abierta una sola vez por proceso. */
export function createService(deps: ServiceDeps = {}): Service {
  const now = deps.now ?? Date.now
  const open = deps.open ?? openReadonly
  let opening: Promise<Db> | null = null

  async function openDatabase(): Promise<Db> {
    const path = resolveDbPath(deps.env ?? process.env)
    if (!path) throw new ServiceError("db_not_found", "OpenCode database not found: set OPENCODE_DB")
    let handle: Db | null = null
    try {
      handle = await open(path)
      const missing = checkSchema(handle)
      if (missing) throw new ServiceError("db_schema_changed", `OpenCode changed its database: column ${missing} is missing`)
      return handle
    } catch (e) {
      handle?.close()
      if (e instanceof ServiceError) throw e
      throw new ServiceError("db_schema_changed", `The OpenCode database cannot be read: ${(e as Error).message}`)
    }
  }

  // La promesa de la apertura: cacheada para que las primeras llamadas en
  // paralelo abran la base una vez, y reseteada ante un fallo para que una llamada
  // posterior vuelva a intentar.
  function database(): Promise<Db> {
    if (!opening) {
      opening = openDatabase().catch((e) => {
        opening = null
        throw e
      })
    }
    return opening
  }

  return {
    report: async (period, scope, directory, sessionId) => {
      const handle = await database()
      const to = now()
      const from = periodStart(period, to)
      const sessions = loadSessions(handle)
      const agents = new Map(sessions.map((s) => [s.id, s.agent]))
      let projectIds: string[] | undefined
      let projectName: string | null = null
      if (scope === "project") {
        const found = (directory ? resolveProject(handle, directory) : null) ?? (sessionId ? resolveProjectBySession(handle, sessionId) : null)
        if (!found) return compute(sessions, [], period, to, scope, null)
        projectIds = found.ids
        projectName = found.name
      }
      // Una session cuenta su conversación entera: la raíz y todo lo que delegó,
      // también cuando la página se abrió desde una session delegada.
      if (scope === "session") {
        const byId = new Map(sessions.map((s) => [s.id, s]))
        const found = sessionId ? byId.get(sessionId) : undefined
        if (!found) return compute(sessions, [], period, to, scope, null)
        const root = rootOf(byId, found.id)
        const ids = sessions.filter((s) => rootOf(byId, s.id) === root).map((s) => s.id)
        const steps = loadSteps(handle, from, to, agents, undefined, ids)
        return compute(sessions, steps, period, to, scope, found.project)
      }
      const steps = loadSteps(handle, from, to, agents, projectIds)
      return compute(sessions, steps, period, to, scope, projectName)
    },
  }
}
