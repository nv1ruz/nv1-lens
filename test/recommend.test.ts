import { describe, expect, it } from "vitest"
import { recommend, type RecommendStats } from "../src/shared/recommend"

const base: RecommendStats = {
  totalTokens: 1_000,
  childShare: 0,
  delegated: 0,
  inline: 0,
  childrenPerDelegated: 0,
  conversations: [],
}

describe("recommend", () => {
  it("says nothing about a quiet period", () => {
    expect(recommend(base)).toEqual([])
  })

  it("fires on a heavy child share", () => {
    const [rec] = recommend({ ...base, childShare: 0.55, delegated: 2 })
    expect(rec.rule).toBe("delegation-share")
    expect(rec.percent).toBeCloseTo(55)
  })

  it("fires when a busy primary never delegates", () => {
    const [rec] = recommend({ ...base, inline: 8 })
    expect(rec.rule).toBe("no-delegation")
  })

  it("does not fire on a few inline conversations", () => {
    expect(recommend({ ...base, inline: 4 })).toEqual([])
  })

  it("fires on a wide fan-out", () => {
    const [rec] = recommend({ ...base, delegated: 1, childrenPerDelegated: 4 })
    expect(rec.rule).toBe("wide-fanout")
  })


  it("fires on a conversation over a day", () => {
    const [rec] = recommend({ ...base, conversations: [{ tokens: 400, spanMs: 2 * 86_400_000 }] })
    expect(rec.rule).toBe("long-conversation")
    expect(rec.percent).toBeCloseTo(40)
    expect(rec.figure).toBe("1 session over 2.0 d")
  })

  it("orders by strength and cuts at five", () => {
    const recs = recommend({ ...base, childShare: 0.9, inline: 8, delegated: 0, childrenPerDelegated: 5, conversations: [{ tokens: 10, spanMs: 3 * 86_400_000 }] })
    expect(recs.length).toBeLessThanOrEqual(5)
    expect(recs[0].percent).toBeGreaterThanOrEqual(recs[recs.length - 1].percent)
  })
})
