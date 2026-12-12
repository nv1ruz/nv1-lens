// El driver read-only: `bun:sqlite` cuando se puede importar, si no `node:sqlite`.
// Sólo el fallo del import se captura y cae al otro; un error de la apertura en sí
// no se captura y rechaza.
export type Row = Record<string, unknown>
export type Db = { all(sql: string, params?: unknown[]): Row[]; close(): void }

/** Abre la base en modo read-only con el driver que haya disponible. */
export async function openReadonly(path: string): Promise<Db> {
  let bun: typeof import("bun:sqlite") | null = null
  try {
    bun = await import("bun:sqlite")
  } catch {
    // no hay bun acá: `node:sqlite` abajo
  }
  if (bun) {
    const handle = new bun.Database(path, { readonly: true })
    return {
      all: (sql, params = []) => handle.query(sql).all(...params) as Row[],
      close: () => handle.close(),
    }
  }
  const { DatabaseSync } = await import("node:sqlite")
  const handle = new DatabaseSync(path, { readOnly: true })
  return {
    all: (sql, params = []) => handle.prepare(sql).all(...params as never[]) as Row[],
    close: () => handle.close(),
  }
}
