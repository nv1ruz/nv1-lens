import { DatabaseSync } from "node:sqlite"

export const NOW = 1_800_000_000_000
export const HOUR = 3_600_000
export const DAY = 86_400_000

// Una base con la forma de la que escribe OpenCode, con los casos que el loader
// cuida: un fork cuyas filas viejas no se pueden contar, un step todavía corriendo
// sin tokens, y un step justo en el extremo exclusivo de la ventana.
export function createFixtureDb(path: string, base: number = NOW): void {
  const db = new DatabaseSync(path)
  db.exec("create table project (id text primary key, worktree text)")
  db.exec("create table session_v2 (id text primary key, parent_id text, fork_session_id text, project_id text, agent text, title text, time_created integer, time_updated integer)")
  db.exec("create table session_message (id text primary key, session_id text, type text, time_created integer, data text)")

  const project = db.prepare("insert into project values (?, ?)")
  project.run("p1", "/home/u/code/alpha/")
  project.run("p2", "/home/u/code/beta")
  project.run("p3", "/home/u/code/alpha/") // the same folder under a second id: both own sessions

  const session = db.prepare("insert into session_v2 values (?, ?, ?, ?, ?, ?, ?, ?)")
  session.run("r1", null, null, "p1", "orch", "Root", base - HOUR, base)
  session.run("c1", "r1", null, "p1", "work", "Child", base - HOUR / 2, base)
  session.run("r2", null, null, "p2", "solo", "Other", base - 2 * HOUR, base)
  session.run("old", null, null, "p1", "orch", "Old", base - 2 * DAY, base - 2 * DAY)
  session.run("f1", "r1", "r1", "p1", "work", "Fork", base - 40 * 60_000, base)
  session.run("r3", null, null, "p3", "orch", "Same folder", base - HOUR, base)

  const message = db.prepare("insert into session_message values (?, ?, ?, ?, ?)")
  const assistant = (id: string, sessionId: string, time: number, input: number | null, agent: string) =>
    message.run(
      id,
      sessionId,
      "assistant",
      time,
      JSON.stringify({
        tokens: input === null ? undefined : { input, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
        agent,
        time: { created: time },
        model: { id: "m", providerID: "p", variant: "default" },
      }),
    )
  assistant("m1", "r1", base - 50 * 60_000, 100, "orch")
  assistant("m2", "c1", base - 20 * 60_000, 300, "work")
  assistant("m3", "r2", base - 10 * 60_000, 200, "solo")
  assistant("m4", "old", base - 2 * DAY, 999, "orch")
  assistant("m5", "r1", base - 5 * 60_000, null, "orch") // still running: no tokens
  assistant("m6", "r1", base, 5, "orch") // at the exclusive end
  assistant("m7", "f1", base - 60 * 60_000, 40, "work") // before the fork: the parent's history
  assistant("m8", "f1", base - 30 * 60_000, 50, "work") // after the fork
  assistant("m9", "r3", base - 15 * 60_000, 70, "orch") // the same folder, the other project id
  db.close()
}
