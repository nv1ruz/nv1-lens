import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, it } from "vitest"
import { createService } from "../src/server/service"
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

const service = (path: string) => createService({ env: { OPENCODE_DB: path }, now: () => NOW })

describe("createService", () => {
  it("answers the steps of the period", async () => {
    const report = await service(fixture()).report("24h", "all", undefined)
    expect(report.totals.steps).toBe(6)
    expect(report.totals.sessions).toBe(3)
    expect(report.totals.subagents).toBe(2)
    expect(report.totals.tokens.input).toBe(720)
  })

  it("widens the window with the period", async () => {
    const report = await service(fixture()).report("7d", "all", undefined)
    expect(report.totals.steps).toBe(7)
    expect(report.totals.sessions).toBe(4)
  })

  it("scopes to the project of a directory, under every id of its worktree", async () => {
    const report = await service(fixture()).report("24h", "project", "/home/u/code/alpha/src")
    expect(report.project).toBe("alpha")
    expect(report.totals.tokens.input).toBe(520)
    expect(report.totals.sessions).toBe(2)
    expect(report.totals.subagents).toBe(2)
  })

  it("scopes to the project of a session when the directory is missing", async () => {
    const report = await service(fixture()).report("24h", "project", undefined, "r3")
    expect(report.project).toBe("alpha")
    expect(report.totals.tokens.input).toBe(520)
    expect(report.totals.sessions).toBe(2)
  })

  it("scopes to the conversation of a session, root and delegated sessions", async () => {
    const report = await service(fixture()).report("24h", "session", undefined, "r1")
    expect(report.totals.tokens.input).toBe(450)
    expect(report.totals.steps).toBe(4)
    expect(report.totals.sessions).toBe(1)
    expect(report.totals.subagents).toBe(2)
  })

  it("scopes to the same conversation when opened from a delegated session", async () => {
    const report = await service(fixture()).report("24h", "session", undefined, "c1")
    expect(report.totals.tokens.input).toBe(450)
    expect(report.totals.sessions).toBe(1)
  })

  it("answers zeros for a session scope without a session", async () => {
    const report = await service(fixture()).report("24h", "session", undefined)
    expect(report.totals.steps).toBe(0)
    expect(report.project).toBeNull()
  })

  it("answers zeros when no project contains the directory", async () => {
    const report = await service(fixture()).report("24h", "project", "/home/u/code/gamma")
    expect(report.project).toBeNull()
    expect(report.totals.steps).toBe(0)
  })

  it("answers db_not_found without a database", async () => {
    await expect(service("/nonexistent/nv1-lens.db").report("24h", "all")).rejects.toMatchObject({ code: "db_not_found" })
  })
})
