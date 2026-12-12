import type { Rpc } from "@opencode/schema/rpc"

export const PERIODS = ["24h", "7d", "30d"] as const
export type Period = (typeof PERIODS)[number]

export const PERIOD_MS: Record<Period, number> = {
  "24h": 86_400_000,
  "7d": 604_800_000,
  "30d": 2_592_000_000,
}

// En el orden en que la tecla `s` los recorre: el proyecto de la session (el
// default), la conversación de esa session, y todos los proyectos.
export const SCOPES = ["project", "session", "all"] as const
export type Scope = (typeof SCOPES)[number]

export type Tokens = {
  input: number
  output: number
  reasoning: number
  cacheRead: number
  cacheWrite: number
}

/** Un juego de tokens en cero, para empezar a acumular. */
export const zeroTokens = (): Tokens => ({ input: 0, output: 0, reasoning: 0, cacheRead: 0, cacheWrite: 0 })
/** La suma de los cinco componentes: input, output, reasoning y las dos cache. */
export const sumTokens = (t: Tokens): number => t.input + t.output + t.reasoning + t.cacheRead + t.cacheWrite
/** La diferencia componente a componente, sin bajar de cero: lo que queda de `a` al restarle `b`. */
export const subTokens = (a: Tokens, b: Tokens): Tokens => ({
  input: Math.max(0, a.input - b.input),
  output: Math.max(0, a.output - b.output),
  reasoning: Math.max(0, a.reasoning - b.reasoning),
  cacheRead: Math.max(0, a.cacheRead - b.cacheRead),
  cacheWrite: Math.max(0, a.cacheWrite - b.cacheWrite),
})

// Un step de asistente: la unidad que lleva tokens y un tiempo, así una ventana
// lo puede cortar. El total de una session no se puede cortar; un step sí.
export type StepRow = {
  sessionId: string
  time: number
  agent: string
  model: string
  tokens: Tokens
}

export type SessionRow = {
  id: string
  parentId: string | null
  projectId: string
  agent: string
  title: string
  project: string
  created: number | null
  updated: number | null
}

export type AgentShare = {
  agent: string
  sessions: number
  subagents: number
  steps: number
  tokens: Tokens
  share: number
}

// Un proyecto del período: sus conversaciones, no sus agents. Suma con el resto
// y es la respuesta a "qué proyecto se lleva los tokens" cuando el scope es `all`.
export type ProjectShare = {
  project: string
  sessions: number
  steps: number
  tokens: Tokens
  share: number
}

export type ModelShare = {
  model: string
  sessions: number
  steps: number
  tokens: Tokens
  share: number
}

export type FamilyChild = {
  agent: string
  sessions: number
  steps: number
  tokens: Tokens
  // La parte del squad, no del período: un hijo se mide contra su familia.
  shareOfFamily: number
}

// Lo que el agent primario hizo en sus propias conversaciones: la familia menos
// lo que delegó. Es su fila en la tabla anidada, y suma con los hijos.
export type FamilyOwn = {
  sessions: number
  steps: number
  tokens: Tokens
  share: number
}

// Un squad: el agent primario de un árbol y los agents a los que delegó, sobre
// los steps del período. Enraizado, no una partición.
export type Family = {
  primary: string
  sessions: number
  subagents: number
  steps: number
  tokens: Tokens
  share: number
  children: FamilyChild[]
  childShare: number
  own: FamilyOwn
}

export type Route = {
  childShare: number
  delegated: number
  inline: number
  childrenPerDelegated: number
}

export type Conversation = {
  id: string
  title: string
  project: string
  agents: string[]
  subagents: number
  steps: number
  tokens: Tokens
  share: number
  spanMs: number
}

export type Totals = {
  tokens: Tokens
  steps: number
  sessions: number
  subagents: number
}

export type Rule = "delegation-share" | "no-delegation" | "wide-fanout" | "long-conversation"

export type ErrorCode = "db_not_found" | "db_schema_changed"

export type Recommendation = {
  rule: Rule
  percent: number
  figure: string
  advice: string
}

export type Report = {
  period: Period
  scope: Scope
  project: string | null
  from: number
  to: number
  generatedAt: number
  totals: Totals
  byAgent: AgentShare[]
  byModel: ModelShare[]
  byProject: ProjectShare[]
  families: Family[]
  route: Route
  conversations: Conversation[]
  orphanChildren: number
  recommendations: Recommendation[]
}

export const RPC_ID = "nv1-lens"

export const rpcDefinition = {
  id: RPC_ID,
  events: {},
  methods: {
    report: {
      input: {
        type: "object",
        properties: {
          period: { type: "string", enum: ["24h", "7d", "30d"] },
          scope: { type: "string", enum: [...SCOPES] },
          directory: { type: "string" },
          sessionId: { type: "string" },
        },
        required: ["period", "scope"],
        additionalProperties: false,
      },
      output: { type: "object" },
      errors: {
        db_not_found: { type: "object" },
        db_schema_changed: { type: "object" },
      },
    },
  },
} satisfies Rpc.PortableDefinition
