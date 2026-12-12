import { describe, expect, it } from "vitest"
import { compute } from "../src/shared/compute"
import { sumTokens, type SessionRow, type StepRow } from "../src/shared/contract"
import { session, step, tokens } from "./rows"

const NOW = 1_800_000_000_000
const HOUR = 3_600_000
const DAY = 86_400_000

const sessions: SessionRow[] = [
  session({ id: "r1", agent: "orch", created: NOW - HOUR, updated: NOW }),
  session({ id: "c1", parentId: "r1", agent: "work", created: NOW - HOUR / 2, updated: NOW }),
  session({ id: "r2", agent: "solo", created: NOW - 2 * HOUR, updated: NOW }),
  session({ id: "old", agent: "orch", created: NOW - 2 * DAY, updated: NOW - 2 * DAY }),
]

const steps: StepRow[] = [
  step({ sessionId: "r1", agent: "orch", time: NOW - 1_000, tokens: tokens(100) }),
  step({ sessionId: "c1", agent: "work", time: NOW - 900, tokens: tokens(300) }),
  step({ sessionId: "r2", agent: "solo", time: NOW - 800, tokens: tokens(200) }),
]

describe("compute", () => {
  it("counts steps, roots and children of the window", () => {
    const report = compute(sessions, steps, "24h", NOW, "all", null)
    expect(report.totals.steps).toBe(3)
    expect(report.totals.sessions).toBe(2)
    expect(report.totals.subagents).toBe(1)
    expect(sumTokens(report.totals.tokens)).toBe(600)
  })

  it("builds a squad rooted at the primary agent", () => {
    const report = compute(sessions, steps, "24h", NOW, "all", null)
    const orch = report.families.find((f) => f.primary === "orch")!
    expect(orch.sessions).toBe(1)
    expect(orch.subagents).toBe(1)
    expect(orch.steps).toBe(2)
    expect(orch.children.map((c) => c.agent)).toEqual(["work"])
    expect(orch.childShare).toBeCloseTo(0.75)
    const solo = report.families.find((f) => f.primary === "solo")!
    expect(solo.children).toEqual([])
  })

  it("keeps the tokens of a delegated agent and the primary's own work", () => {
    const report = compute(sessions, steps, "24h", NOW, "all", null)
    const orch = report.families.find((f) => f.primary === "orch")!
    expect(orch.children[0].tokens).toEqual(tokens(300))
    expect(orch.own.sessions).toBe(1)
    expect(orch.own.steps).toBe(1)
    expect(sumTokens(orch.own.tokens)).toBe(100)
    expect(orch.own.share).toBeCloseTo(100 / 600)
    const solo = report.families.find((f) => f.primary === "solo")!
    expect(sumTokens(solo.own.tokens)).toBe(200)
  })

  it("reports the route of the period", () => {
    const report = compute(sessions, steps, "24h", NOW, "all", null)
    expect(report.route.delegated).toBe(1)
    expect(report.route.inline).toBe(1)
    expect(report.route.childShare).toBeCloseTo(0.5)
    expect(report.route.childrenPerDelegated).toBeCloseTo(1)
  })

  it("counts sessions and steps per agent", () => {
    const report = compute(sessions, steps, "24h", NOW, "all", null)
    expect(report.byAgent.map((a) => a.agent)).toEqual(["work", "solo", "orch"])
    const work = report.byAgent[0]
    expect(work.sessions).toBe(1)
    expect(work.subagents).toBe(1)
    expect(work.steps).toBe(1)
  })

  it("groups conversations by project over all of them", () => {
    const rows = [
      session({ id: "a1", agent: "x", project: "alpha" }),
      session({ id: "b1", agent: "y", project: "beta" }),
      session({ id: "b2", agent: "y", project: "beta" }),
    ]
    const window = [
      step({ sessionId: "a1", tokens: tokens(100) }),
      step({ sessionId: "b1", tokens: tokens(300) }),
      step({ sessionId: "b2", tokens: tokens(100) }),
    ]
    const report = compute(rows, window, "24h", NOW, "all", null)
    expect(report.byProject.map((p) => [p.project, p.sessions, p.steps])).toEqual([
      ["beta", 2, 2],
      ["alpha", 1, 1],
    ])
    expect(report.byProject[0].share).toBeCloseTo(0.8)
  })

  it("counts sessions and steps per model", () => {
    const report = compute(sessions, steps, "24h", NOW, "all", null)
    expect(report.byModel).toHaveLength(1)
    expect(report.byModel[0]).toMatchObject({ model: "m", sessions: 3, steps: 3 })
  })


  it("takes the scope and the project through to the report", () => {
    const report = compute(sessions, steps, "24h", NOW, "project", "alpha")
    expect(report.scope).toBe("project")
    expect(report.project).toBe("alpha")
  })

  it("counts a child whose parent is not in the database", () => {
    const orphanSessions = [session({ id: "c2", parentId: "gone", agent: "work" })]
    const orphanSteps = [step({ sessionId: "c2", agent: "work", time: NOW - 1, tokens: tokens(50) })]
    const report = compute(orphanSessions, orphanSteps, "24h", NOW, "all", null)
    expect(report.orphanChildren).toBe(1)
    expect(report.totals.sessions).toBe(1)
    expect(report.totals.subagents).toBe(1)
  })

  it("follows a cycle to a root instead of looping", () => {
    const cycle = [session({ id: "a", parentId: "b", agent: "a" }), session({ id: "b", parentId: "a", agent: "b" })]
    const cycleSteps = [step({ sessionId: "a", time: NOW - 1, tokens: tokens(10) }), step({ sessionId: "b", time: NOW - 1, tokens: tokens(20) })]
    const report = compute(cycle, cycleSteps, "24h", NOW, "all", null)
    expect(report.totals.sessions).toBe(2)
    expect(sumTokens(report.totals.tokens)).toBe(30)
  })
})
