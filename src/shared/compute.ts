import {
  subTokens,
  sumTokens,
  zeroTokens,
  type AgentShare,
  type Conversation,
  type Family,
  type FamilyChild,
  type ModelShare,
  type Period,
  type ProjectShare,
  type Report,
  type Route,
  type Scope,
  type SessionRow,
  type StepRow,
  type Tokens,
} from "./contract"
import { recommend, type RecommendStats } from "./recommend"
import { periodStart } from "./window"

const addTokens = (a: Tokens, b: Tokens): void => {
  a.input += b.input
  a.output += b.output
  a.reasoning += b.reasoning
  a.cacheRead += b.cacheRead
  a.cacheWrite += b.cacheWrite
}

const shareOf = (tokens: number, total: number): number => (total > 0 ? tokens / total : 0)

// El root de una session: camina `parentId` mientras el padre exista y no se
// haya visitado en esta caminata. Un padre ausente deja la session como su propio
// root; un ciclo se detiene en el primer miembro que vuelve a encontrar.
export function rootOf(byId: Map<string, SessionRow>, id: string): string {
  let current = id
  const visited = new Set([current])
  for (;;) {
    const parent = byId.get(current)?.parentId
    if (parent == null || !byId.has(parent)) break
    if (visited.has(parent)) {
      current = parent
      break
    }
    current = parent
    visited.add(parent)
  }
  return current
}

type AgentAcc = { sessions: Set<string>; subagents: Set<string>; steps: number; tokens: Tokens }
type ChildAcc = { sessions: Set<string>; steps: number; tokens: Tokens }
type ConvAcc = {
  root: string
  title: string
  project: string
  agents: Set<string>
  children: Map<string, ChildAcc>
  sessions: Set<string>
  subagents: Set<string>
  steps: number
  tokens: Tokens
  first: number
  last: number
}

const agentAcc = (): AgentAcc => ({ sessions: new Set(), subagents: new Set(), steps: 0, tokens: zeroTokens() })

/**
 * El report de un período. Los `steps` llegan ya cortados a la ventana, así que
 * cada cifra es el trabajo dentro de ella — no el total de una session completa.
 * Las sessions cuentan sus roots; los subagents, los hijos que produjeron steps.
 */
export function compute(
  sessions: SessionRow[],
  steps: StepRow[],
  period: Period,
  now: number,
  scope: Scope,
  project: string | null,
): Report {
  const from = periodStart(period, now)
  const byId = new Map(sessions.map((s) => [s.id, s]))
  const grand = zeroTokens()
  const agents = new Map<string, AgentAcc>()
  const models = new Map<string, AgentAcc>()
  const convs = new Map<string, ConvAcc>()
  const childSessions = new Set<string>()
  let childTokens = 0

  for (const step of steps) {
    addTokens(grand, step.tokens)
    const session = byId.get(step.sessionId)
    const parentId = session?.parentId ?? null
    const isChild = parentId !== null

    const agent = agents.get(step.agent) ?? agentAcc()
    agent.sessions.add(step.sessionId)
    if (isChild) agent.subagents.add(step.sessionId)
    agent.steps += 1
    addTokens(agent.tokens, step.tokens)
    agents.set(step.agent, agent)

    const model = models.get(step.model) ?? agentAcc()
    model.sessions.add(step.sessionId)
    model.steps += 1
    addTokens(model.tokens, step.tokens)
    models.set(step.model, model)

    if (isChild) childSessions.add(step.sessionId)
    if (isChild) childTokens += sumTokens(step.tokens)

    const root = rootOf(byId, step.sessionId)
    const conv = convs.get(root) ?? {
      root,
      title: "",
      project: "",
      agents: new Set<string>(),
      children: new Map<string, ChildAcc>(),
      sessions: new Set<string>(),
      subagents: new Set<string>(),
      steps: 0,
      tokens: zeroTokens(),
      first: Infinity,
      last: -Infinity,
    }
    conv.agents.add(step.agent)
    conv.sessions.add(step.sessionId)
    if (isChild) conv.subagents.add(step.sessionId)
    conv.steps += 1
    addTokens(conv.tokens, step.tokens)
    if (step.time < conv.first) conv.first = step.time
    if (step.time > conv.last) conv.last = step.time
    if (isChild) {
      const child = conv.children.get(step.agent) ?? { sessions: new Set(), steps: 0, tokens: zeroTokens() }
      child.sessions.add(step.sessionId)
      child.steps += 1
      addTokens(child.tokens, step.tokens)
      conv.children.set(step.agent, child)
    }
    convs.set(root, conv)
  }

  for (const conv of convs.values()) {
    const root = byId.get(conv.root)
    if (root) {
      conv.title = root.title
      conv.project = root.project
      continue
    }
    const earliest = [...conv.sessions].map((id) => byId.get(id)).filter((s): s is SessionRow => s !== undefined).sort((a, b) => (a.created ?? 0) - (b.created ?? 0))[0]
    conv.title = earliest?.title ?? "?"
    conv.project = earliest?.project ?? "?"
  }

  const totalTokens = sumTokens(grand)

  const byAgent: AgentShare[] = [...agents.entries()]
    .map(([agent, acc]) => ({ agent, sessions: acc.sessions.size, subagents: acc.subagents.size, steps: acc.steps, tokens: acc.tokens, share: shareOf(sumTokens(acc.tokens), totalTokens) }))
    .sort((a, b) => sumTokens(b.tokens) - sumTokens(a.tokens))

  const byModel: ModelShare[] = [...models.entries()]
    .map(([model, acc]) => ({ model, sessions: acc.sessions.size, steps: acc.steps, tokens: acc.tokens, share: shareOf(sumTokens(acc.tokens), totalTokens) }))
    .sort((a, b) => sumTokens(b.tokens) - sumTokens(a.tokens))

  const families = new Map<string, { sessions: number; subagents: number; steps: number; tokens: Tokens; childTokens: number; children: Map<string, ChildAcc> }>()
  for (const conv of convs.values()) {
    const primary = byId.get(conv.root)?.agent ?? [...conv.agents][0] ?? "?"
    const family = families.get(primary) ?? { sessions: 0, subagents: 0, steps: 0, tokens: zeroTokens(), childTokens: 0, children: new Map<string, ChildAcc>() }
    family.sessions += 1
    family.subagents += conv.subagents.size
    family.steps += conv.steps
    addTokens(family.tokens, conv.tokens)
    for (const [agent, child] of conv.children) {
      const target = family.children.get(agent) ?? { sessions: new Set(), steps: 0, tokens: zeroTokens() }
      for (const id of child.sessions) target.sessions.add(id)
      target.steps += child.steps
      addTokens(target.tokens, child.tokens)
      family.children.set(agent, target)
      family.childTokens += sumTokens(child.tokens)
    }
    families.set(primary, family)
  }

  const familyRows: Family[] = [...families.entries()]
    .map(([primary, family]) => {
      const total = sumTokens(family.tokens)
      const children: FamilyChild[] = [...family.children.entries()]
        .map(([agent, child]) => ({ agent, sessions: child.sessions.size, steps: child.steps, tokens: child.tokens, shareOfFamily: shareOf(sumTokens(child.tokens), total) }))
        .sort((a, b) => sumTokens(b.tokens) - sumTokens(a.tokens))
      // Lo propio del primario: la familia menos sus hijos, así las filas anidadas suman la fila del squad.
      const childSteps = children.reduce((sum, child) => sum + child.steps, 0)
      const childTokens = children.reduce((sum, child) => {
        addTokens(sum, child.tokens)
        return sum
      }, zeroTokens())
      const ownTokens = subTokens(family.tokens, childTokens)
      const own = { sessions: family.sessions, steps: family.steps - childSteps, tokens: ownTokens, share: shareOf(sumTokens(ownTokens), totalTokens) }
      return { primary, sessions: family.sessions, subagents: family.subagents, steps: family.steps, tokens: family.tokens, share: shareOf(total, totalTokens), children, childShare: shareOf(family.childTokens, total), own }
    })
    .sort((a, b) => sumTokens(b.tokens) - sumTokens(a.tokens))

  const delegated = [...convs.values()].filter((conv) => conv.subagents.size > 0).length
  const route: Route = {
    childShare: shareOf(childTokens, totalTokens),
    delegated,
    inline: convs.size - delegated,
    childrenPerDelegated: delegated > 0 ? childSessions.size / delegated : 0,
  }

  // Todas las conversaciones, antes de recortar el listado que muestra la página:
  // el proyecto agrupa el total, no sólo las cinco más caras.
  const allConversations: Conversation[] = [...convs.values()]
    .map((conv) => {
      const created = byId.get(conv.root)?.created ?? conv.first
      return {
        id: conv.root,
        title: conv.title,
        project: conv.project,
        agents: [...conv.agents].sort(),
        subagents: conv.subagents.size,
        steps: conv.steps,
        tokens: conv.tokens,
        share: shareOf(sumTokens(conv.tokens), totalTokens),
        spanMs: Math.max(0, conv.last - (created > 0 ? created : conv.first)),
      }
    })
    .sort((a, b) => sumTokens(b.tokens) - sumTokens(a.tokens))

  const byProjectMap = new Map<string, { sessions: number; steps: number; tokens: Tokens }>()
  for (const conv of allConversations) {
    const acc = byProjectMap.get(conv.project) ?? { sessions: 0, steps: 0, tokens: zeroTokens() }
    acc.sessions += 1
    acc.steps += conv.steps
    addTokens(acc.tokens, conv.tokens)
    byProjectMap.set(conv.project, acc)
  }
  const byProject: ProjectShare[] = [...byProjectMap.entries()]
    .map(([project, acc]) => ({ project, sessions: acc.sessions, steps: acc.steps, tokens: acc.tokens, share: shareOf(sumTokens(acc.tokens), totalTokens) }))
    .sort((a, b) => sumTokens(b.tokens) - sumTokens(a.tokens))

  const conversations = allConversations.slice(0, 5)

  const orphans = [...childSessions].filter((id) => {
    const parentId = byId.get(id)?.parentId
    return parentId != null && !byId.has(parentId)
  }).length

  const stats: RecommendStats = {
    totalTokens,
    childShare: route.childShare,
    delegated: route.delegated,
    inline: route.inline,
    childrenPerDelegated: route.childrenPerDelegated,
    conversations: [...convs.values()].map((conv) => ({ tokens: sumTokens(conv.tokens), spanMs: Math.max(0, conv.last - conv.first) })),
  }

  return {
    period,
    scope,
    project,
    from,
    to: now,
    generatedAt: now,
    totals: { tokens: grand, steps: steps.length, sessions: convs.size, subagents: childSessions.size },
    byAgent,
    byModel,
    byProject,
    families: familyRows,
    route,
    conversations,
    orphanChildren: orphans,
    recommendations: recommend(stats),
  }
}
