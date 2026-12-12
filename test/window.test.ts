import { describe, expect, it } from "vitest"
import { periodStart } from "../src/shared/window"

describe("periodStart", () => {
  const now = new Date(2026, 11, 12, 15, 30).getTime() // local time

  it("rolls the last 24 hours", () => {
    expect(periodStart("24h", now)).toBe(now - 86_400_000)
  })

  it("starts seven calendar days at the local midnight of the first", () => {
    expect(periodStart("7d", now)).toBe(new Date(2026, 11, 6, 0, 0, 0, 0).getTime())
  })

  it("starts thirty calendar days at the local midnight of the first", () => {
    expect(periodStart("30d", now)).toBe(new Date(2026, 10, 13, 0, 0, 0, 0).getTime())
  })
})
