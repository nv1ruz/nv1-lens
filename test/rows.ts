import { zeroTokens, type SessionRow, type StepRow, type Tokens } from "../src/shared/contract"

export function session(p: Partial<SessionRow> & { id: string }): SessionRow {
  return {
    id: p.id,
    parentId: p.parentId ?? null,
    projectId: p.projectId ?? "p1",
    agent: p.agent ?? "?",
    title: p.title ?? "Untitled",
    project: p.project ?? "alpha",
    created: p.created ?? 0,
    updated: p.updated ?? 0,
  }
}

export function step(p: Partial<StepRow> & { sessionId: string; tokens: Tokens }): StepRow {
  return { sessionId: p.sessionId, time: p.time ?? 0, agent: p.agent ?? "?", model: p.model ?? "m", tokens: p.tokens }
}

export function tokens(input: number, output = 0): Tokens {
  return { ...zeroTokens(), input, output }
}
