import { describe, expect, it } from "vitest"
import { count, duration, fmt, fmtCompact, hiddenName, pct } from "../src/shared/format"

describe("fmtCompact", () => {
  it("keeps the shortest form that reads the same", () => {
    expect(fmtCompact(986)).toBe("986")
    expect(fmtCompact(12_400)).toBe("12.4k")
    expect(fmtCompact(726_070)).toBe("726.1k")
    expect(fmtCompact(52_671_704)).toBe("52.7M")
    expect(fmtCompact(1_000_000)).toBe("1M")
    expect(fmtCompact(4_109_418_208)).toBe("4.1B")
  })
})

describe("the rest of the texts", () => {
  it("formats the exact figures", () => {
    expect(fmt(4_109_418_208)).toBe("4,109,418,208")
    expect(pct(0.144)).toBe("14.4%")
    expect(duration(2.4 * 86_400_000)).toBe("2.4 d")
    expect(hiddenName("conv", "ses_abcdef123456")).toBe("conv 123456")
  })

  it("agrees with a single unit", () => {
    expect(count(1, "session")).toBe("1 session")
    expect(count(2, "session")).toBe("2 sessions")
    expect(count(1200, "step")).toBe("1,200 steps")
  })
})
