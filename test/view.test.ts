import { describe, expect, it } from "vitest"
import { zeroTokens } from "../src/shared/contract"
import { barText, cacheHit, colorIndex, contextLabel, formatRange, nextPeriod, nextScope, shadeOf, visibleProject, visibleTitle } from "../src/tui/view"

describe("nextPeriod", () => {
  it("wraps around", () => {
    expect(nextPeriod("24h", -1)).toBe("30d")
    expect(nextPeriod("30d", 1)).toBe("24h")
    expect(nextPeriod("7d", 1)).toBe("30d")
  })
})

describe("nextScope", () => {
  it("cycles through the three scopes when the page has a session", () => {
    expect(nextScope("project", true)).toBe("session")
    expect(nextScope("session", true)).toBe("all")
    expect(nextScope("all", true)).toBe("project")
  })
  it("skips the session scope when there is no session", () => {
    expect(nextScope("project", false)).toBe("all")
    expect(nextScope("all", false)).toBe("project")
  })
})

describe("barText", () => {
  it("is empty for no part and no width", () => {
    expect(barText(0, 8)).toBe("")
    expect(barText(0.5, 0)).toBe("")
  })
  it("never exceeds the cells", () => {
    for (const part of [0.01, 0.13, 0.5, 0.99, 1]) expect([...barText(part, 8)].length).toBeLessThanOrEqual(8)
  })
})

describe("hidden names", () => {
  it("hides the title and the project", () => {
    expect(visibleTitle("Secret plan", "ses_abcdef123456", true)).toBe("conv 123456")
    expect(visibleTitle("Secret plan", "ses_abcdef123456", false)).toBe("Secret plan")
    expect(visibleProject("alpha", true)).toBe("project")
    expect(visibleProject("alpha", false)).toBe("alpha")
  })
})

describe("formatRange", () => {
  it("prints a range for every period", () => {
    const now = 1_800_000_000_000
    expect(formatRange("24h", now - 86_400_000, now)).toContain("–")
    expect(formatRange("7d", now - 7 * 86_400_000, now).length).toBeGreaterThan(0)
  })
})

// La regresión del 2026-12-12: la página le pasó una escala de hues al renderer
// donde se esperaba un RGBA, y el host crasheó en `.length`. Una sombra es siempre
// un valor de la escala, nunca la escala.
describe("shadeOf", () => {
  const shade = (v: number) => ({ r: v, g: v, b: v })
  const scale = { 100: shade(0.9), 400: shade(0.5), 900: shade(0.05) }

  it("returns a shade of the scale, not the scale", () => {
    const back = shade(0)
    const picked = shadeOf(scale, back, shade(1))
    expect(picked).toBe(scale[400])
    expect(picked).not.toBe(scale as unknown)
  })

  it("falls back when no shade is readable", () => {
    const fallback = shade(1)
    const dark = { 900: shade(0.01) }
    expect(shadeOf(dark, shade(0), fallback)).toBe(fallback)
  })
})

describe("colorIndex", () => {
  it("keeps a name in its place and handles an empty palette", () => {
    expect(colorIndex("bm-ai-worker", 6)).toBe(colorIndex("bm-ai-worker", 6))
    expect(colorIndex("bm-ai-worker", 0)).toBe(0)
    expect(colorIndex("bm-ai-worker", 6)).toBeLessThan(6)
  })
})

describe("cacheHit", () => {
  it("is cache read over the prompt tokens", () => {
    expect(cacheHit({ ...zeroTokens(), input: 100, cacheRead: 900 })).toBeCloseTo(0.9)
    expect(cacheHit({ ...zeroTokens(), input: 0, cacheRead: 0 })).toBe(0)
    expect(cacheHit({ ...zeroTokens(), input: 0, cacheRead: 50 })).toBe(1)
  })
})

describe("contextLabel", () => {
  it("names the buckets of the host and falls back to the id", () => {
    expect(contextLabel("agents_local")).toBe("AGENTS.md (project)")
    expect(contextLabel("cm_catalog")).toBe("code mode catalog")
    expect(contextLabel("files")).toBe("files")
    expect(contextLabel("shell")).toBe("shell")
    expect(contextLabel("media")).toBe("media")
    expect(contextLabel("weird_id")).toBe("weird id")
  })
})
