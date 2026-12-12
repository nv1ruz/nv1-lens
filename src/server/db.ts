// Dónde vive la base de OpenCode y si tiene las columnas que el loader lee.
// Búsquedas puras sobre el `io` recibido; nada lee tablas.
import { existsSync, readdirSync, statSync } from "node:fs"
import { isAbsolute, join, resolve } from "node:path"
import type { Db } from "./driver"

export type PathIo = { exists(path: string): boolean; newest(dir: string): string | null }

// Las columnas que el loader espera, en orden de chequeo.
const SPEC: [string, string[]][] = [
  ["session_v2", ["id", "parent_id", "fork_session_id", "project_id", "agent", "title", "time_created", "time_updated"]],
  ["project", ["id", "worktree"]],
  ["session_message", ["session_id", "type", "time_created", "data"]],
]

/**
 * La ruta de la base: `OPENCODE_DB` cuando está seteada y existe (una absoluta es
 * el archivo; una relativa se resuelve contra el directorio de datos, como hace
 * OpenCode; una variable seteada cuyo archivo falta devuelve null), si no el
 * `opencode.db` del directorio de datos, si no el `opencode*.db` más nuevo de ese
 * directorio, si no null.
 */
export function resolveDbPath(env: Record<string, string | undefined>, io: PathIo = fsIo): string | null {
  const openCodeDb = env.OPENCODE_DB
  if (openCodeDb) {
    const candidate = isAbsolute(openCodeDb) ? openCodeDb : resolve(dataDir(env), openCodeDb)
    return io.exists(candidate) ? candidate : null
  }
  const std = join(dataDir(env), "opencode.db")
  if (io.exists(std)) return std
  return io.newest(dataDir(env))
}

function dataDir(env: Record<string, string | undefined>): string {
  return join(env.XDG_DATA_HOME ?? join(env.HOME ?? "", ".local/share"), "opencode")
}

/**
 * La primera table.column que falta de la spec, en el orden de la spec, o null si
 * están todas. Una tabla que falta reporta su primera columna. Tira si el archivo
 * no es una base SQLite o está bloqueado.
 */
export function checkSchema(db: Db): string | null {
  for (const [table, columns] of SPEC) {
    const present = new Set(db.all(`pragma table_info(${table})`).map((r) => r.name))
    for (const column of columns) if (!present.has(column)) return `${table}.${column}`
  }
  return null
}

const fsIo: PathIo = {
  exists: (path) => existsSync(path),
  newest: (dir) => {
    let names: string[]
    try {
      names = readdirSync(dir)
    } catch {
      return null
    }
    let best: string | null = null
    let bestTime = -1
    for (const name of names) {
      if (!/^opencode.*\.db$/.test(name)) continue
      let mtime: number
      try {
        const st = statSync(join(dir, name))
        if (!st.isFile()) continue
        mtime = st.mtimeMs
      } catch {
        continue
      }
      if (mtime > bestTime) {
        bestTime = mtime
        best = join(dir, name)
      }
    }
    return best
  },
}
