// El loader: filas de la base de OpenCode a las filas que `compute` recibe. Una
// fila que no se puede leer se saltea, nunca hace fallar el report.
import type { SessionRow, StepRow } from "../shared/contract"
import type { Db } from "./driver"

const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0)
const numOrNull = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null)
const str = (v: unknown): string => (typeof v === "string" ? v : "")
const obj = (v: unknown): Record<string, unknown> | null => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : null)

const basename = (path: string): string => path.replace(/[\\/]+$/, "").split(/[\\/]/).pop() || "?"

function parseData(raw: unknown): Record<string, unknown> | null {
  if (typeof raw !== "string") return null
  try {
    return obj(JSON.parse(raw))
  } catch {
    return null
  }
}

/** `id`, con `#variant` salvo que la variante sea la default; `?` sin model. */
export function modelKey(model: { id: string; variant?: string } | undefined): string {
  if (!model || typeof model.id !== "string" || model.id === "") return "?"
  return model.variant && model.variant !== "default" ? `${model.id}#${model.variant}` : model.id
}

// Una session forkeada copia las filas de su padre, tokens incluidos, con sus
// tiempos originales; las filas anteriores al fork son la historia del padre y no
// se pueden contar de nuevo.
const FORK_GUARD = (row: string) => `(s.fork_session_id is null or s.time_created is null or ${row}.time_created >= s.time_created)`

/** Cada session de la base, con el nombre de su proyecto. */
export function loadSessions(db: Db): SessionRow[] {
  const names = new Map<string, string>()
  for (const r of db.all("select id, worktree from project")) names.set(str(r.id), basename(str(r.worktree)))
  const sessions: SessionRow[] = []
  for (const r of db.all("select id, parent_id, project_id, agent, title, time_created, time_updated from session_v2")) {
    const id = str(r.id)
    if (id === "") continue
    const projectId = str(r.project_id)
    sessions.push({
      id,
      parentId: r.parent_id == null ? null : str(r.parent_id),
      projectId,
      agent: str(r.agent),
      title: str(r.title),
      project: names.get(projectId) ?? "?",
      created: numOrNull(r.time_created),
      updated: numOrNull(r.time_updated),
    })
  }
  return sessions
}

/** Los steps de asistente de la ventana `[from, to)`, opcionalmente de un proyecto o de un conjunto de sessions. */
export function loadSteps(db: Db, from: number, to: number, agents: ReadonlyMap<string, string>, projectIds?: readonly string[], sessionIds?: readonly string[]): StepRow[] {
  if (projectIds?.length === 0 || sessionIds?.length === 0) return []
  const params: unknown[] = [from, to]
  const where: string[] = []
  if (projectIds !== undefined) {
    where.push(`s.project_id in (${projectIds.map(() => "?").join(", ")})`)
    params.push(...projectIds)
  }
  if (sessionIds !== undefined) {
    where.push(`m.session_id in (${sessionIds.map(() => "?").join(", ")})`)
    params.push(...sessionIds)
  }
  const scoped = where.length > 0 ? ` and ${where.join(" and ")}` : ""
  const rows = db.all(
    `select m.session_id, m.data, m.time_created from session_message m left join session_v2 s on s.id = m.session_id
     where m.type = 'assistant' and m.time_created >= ? and m.time_created < ? and ${FORK_GUARD("m")}${scoped}`,
    params,
  )
  const steps: StepRow[] = []
  for (const r of rows) {
    const d = parseData(r.data)
    if (!d) continue
    // Un step que todavía corre no tiene tokens: cuenta como step y no suma nada,
    // igual que lo cuenta el comando.
    const tokens = obj(d.tokens) ?? {}
    const input = typeof tokens.input === "number" && Number.isFinite(tokens.input) ? tokens.input : 0
    const cache = obj(tokens.cache) ?? {}
    const sessionId = str(r.session_id)
    const created = obj(d.time)?.created
    steps.push({
      sessionId,
      time: typeof created === "number" && Number.isFinite(created) ? created : num(r.time_created),
      agent: str(d.agent) || agents.get(sessionId) || "?",
      model: modelKey(d.model as { id: string; variant?: string } | undefined),
      tokens: {
        input,
        output: num(tokens.output),
        reasoning: num(tokens.reasoning),
        cacheRead: num(cache.read),
        cacheWrite: num(cache.write),
      },
    })
  }
  return steps
}

/**
 * El proyecto de una session: el worktree del proyecto al que pertenece, con
 * todas las ids que comparten ese worktree. La página manda la session desde la
 * que se abrió, así el scope no depende del directorio que expone la terminal.
 */
export function resolveProjectBySession(db: Db, sessionId: string): { name: string; ids: string[] } | null {
  const row = db.all("select project_id from session_v2 where id = ?", [sessionId])[0]
  const projectId = str(row?.project_id)
  if (projectId === "") return null
  const project = db.all("select id, worktree from project where id = ?", [projectId])[0]
  const worktree = str(project?.worktree)
  if (worktree === "") return null
  const ids = db.all("select id from project where worktree = ?", [worktree]).map((r) => str(r.id)).filter((id) => id !== "")
  return { name: basename(worktree), ids }
}

/**
 * El proyecto cuyo worktree es el ancestro más largo de `directory`. La base
 * puede tener varias filas para un worktree —dos ids, la misma carpeta— así que
 * vuelve toda id de ese worktree: las sessions pueden pertenecer a cualquiera.
 */
export function resolveProject(db: Db, directory: string): { name: string; ids: string[] } | null {
  const normalize = (path: string) => path.replace(/[\\/]+$/, "")
  const target = normalize(directory)
  const projects = db.all("select id, worktree from project").map((r) => ({ id: str(r.id), worktree: normalize(str(r.worktree)) }))
  let best = ""
  for (const project of projects) {
    if (project.worktree === "") continue
    const inside = target === project.worktree || target.startsWith(`${project.worktree}/`) || target.startsWith(`${project.worktree}\\`)
    if (inside && project.worktree.length > best.length) best = project.worktree
  }
  if (best === "") return null
  const ids = projects.filter((project) => project.worktree === best).map((project) => project.id)
  return { name: basename(best), ids }
}
