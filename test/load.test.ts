import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, it } from "vitest"
import { openReadonly } from "../src/server/driver"
import { loadSessions, loadSteps, resolveProject, resolveProjectBySession } from "../src/server/load"
import { NOW, createFixtureDb } from "./fixture-db"

const dirs: string[] = []
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), "nv1-lens-"))
  dirs.push(dir)
  const path = join(dir, "opencode.db")
  createFixtureDb(path)
  return path
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe("loadSessions", () => {
  it("reads every session with the name of its project", async () => {
    const db = await openReadonly(fixture())
    const sessions = loadSessions(db)
    expect(sessions).toHaveLength(6)
    const r1 = sessions.find((s) => s.id === "r1")!
    expect(r1.agent).toBe("orch")
    expect(r1.project).toBe("alpha")
    expect(r1.parentId).toBeNull()
    db.close()
  })
})

describe("loadSteps", () => {
  it("reads the assistant steps of the window, counting one without tokens", async () => {
    const db = await openReadonly(fixture())
    const agents = new Map(loadSessions(db).map((s) => [s.id, s.agent]))
    const steps = loadSteps(db, NOW - 86_400_000, NOW, agents)
    expect(steps.map((s) => s.sessionId).sort()).toEqual(["c1", "f1", "r1", "r1", "r2", "r3"])
    expect(steps.reduce((total, s) => total + s.tokens.input, 0)).toBe(720)
    db.close()
  })

  it("keeps only the steps after a fork's creation", async () => {
    const db = await openReadonly(fixture())
    const agents = new Map(loadSessions(db).map((s) => [s.id, s.agent]))
    const steps = loadSteps(db, NOW - 86_400_000, NOW, agents).filter((s) => s.sessionId === "f1")
    expect(steps).toHaveLength(1)
    expect(steps[0].tokens.input).toBe(50)
    db.close()
  })

  it("cuts to every id that shares the project's worktree", async () => {
    const db = await openReadonly(fixture())
    const agents = new Map(loadSessions(db).map((s) => [s.id, s.agent]))
    const steps = loadSteps(db, NOW - 86_400_000, NOW, agents, ["p1", "p3"])
    expect(steps.reduce((total, s) => total + s.tokens.input, 0)).toBe(520)
    db.close()
  })

  it("cuts to the given sessions", async () => {
    const db = await openReadonly(fixture())
    const agents = new Map(loadSessions(db).map((s) => [s.id, s.agent]))
    const steps = loadSteps(db, NOW - 86_400_000, NOW, agents, undefined, ["r1", "c1", "f1"])
    expect(steps.reduce((total, s) => total + s.tokens.input, 0)).toBe(450)
    db.close()
  })
})

describe("resolveProject", () => {
  it("picks the longest worktree that contains the directory, with every id of it", async () => {
    const db = await openReadonly(fixture())
    expect(resolveProject(db, "/home/u/code/alpha/src")).toEqual({ name: "alpha", ids: ["p1", "p3"] })
    expect(resolveProject(db, "/home/u/code/beta")).toEqual({ name: "beta", ids: ["p2"] })
    expect(resolveProject(db, "/home/u/code/gamma")).toBeNull()
    db.close()
  })

  it("resolves the project of a session, under every id of its worktree", async () => {
    const db = await openReadonly(fixture())
    expect(resolveProjectBySession(db, "r3")).toEqual({ name: "alpha", ids: ["p1", "p3"] })
    expect(resolveProjectBySession(db, "gone")).toBeNull()
    db.close()
  })
})
