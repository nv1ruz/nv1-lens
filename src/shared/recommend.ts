import { duration, fmt, pct } from "./format"
import type { Recommendation } from "./contract"

export type RecommendStats = {
  totalTokens: number
  childShare: number
  delegated: number
  inline: number
  childrenPerDelegated: number
  conversations: { tokens: number; spanMs: number }[]
}

const oneDecimal = (x: number): number => Math.round(x * 10) / 10
const DAY = 86_400_000

// Las reglas de origen son genéricas a propósito: no nombran ningún squad ni rol,
// así valen para cualquier conjunto de agents.
function delegationShare(s: RecommendStats): Recommendation | null {
  if (s.childShare <= 0.4) return null
  return {
    rule: "delegation-share",
    percent: oneDecimal(100 * s.childShare),
    figure: `children carry ${pct(s.childShare)} of the tokens`,
    advice: "Review what a delegated conversation adds before it ships",
  }
}

function noDelegation(s: RecommendStats): Recommendation | null {
  if (s.inline < 5 || s.delegated > 0) return null
  return {
    rule: "no-delegation",
    percent: 100,
    figure: `${fmt(s.inline)} conversations, none delegated`,
    advice: "Check that inline-first is a choice, not the only path",
  }
}

function wideFanout(s: RecommendStats): Recommendation | null {
  if (s.childrenPerDelegated < 3) return null
  return {
    rule: "wide-fanout",
    percent: oneDecimal(Math.min(100, 20 * s.childrenPerDelegated)),
    figure: `each delegated conversation opens ${s.childrenPerDelegated.toFixed(1)} children`,
    advice: "Trim the handoffs: a wide tree costs a wide report",
  }
}

function longConversation(s: RecommendStats): Recommendation | null {
  const over = s.conversations.filter((conv) => conv.spanMs > DAY)
  if (over.length === 0 || s.totalTokens === 0) return null
  const tokens = over.reduce((total, conv) => total + conv.tokens, 0)
  const longest = over.reduce((max, conv) => Math.max(max, conv.spanMs), 0)
  return {
    rule: "long-conversation",
    percent: oneDecimal((100 * tokens) / s.totalTokens),
    figure: `${fmt(over.length)} conversations over ${duration(longest)}`,
    advice: "One conversation per task",
  }
}

/** Las reglas que disparan, de la más fuerte a la más débil, como mucho cinco. */
export function recommend(s: RecommendStats): Recommendation[] {
  return [delegationShare(s), noDelegation(s), wideFanout(s), longConversation(s)]
    .filter((r): r is Recommendation => r !== null)
    .sort((a, b) => b.percent - a.percent)
    .slice(0, 5)
}
