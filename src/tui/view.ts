import type { SessionContextUsageBucketID } from "@opencode/client"
import { PERIODS, SCOPES, type Period, type Scope, type Tokens } from "../shared/contract"
import { hiddenName } from "../shared/format"

/** El período siguiente en `dir`, dando la vuelta: ("30d", 1) da "24h". */
export function nextPeriod(p: Period, dir: 1 | -1, periods: readonly Period[] = PERIODS): Period {
  const i = periods.indexOf(p)
  return i < 0 ? periods[0] : periods[(i + dir + periods.length) % periods.length]
}

/** El scope que sigue en el ciclo. `session` se saltea cuando la página no sabe desde qué session se abrió. */
export function nextScope(scope: Scope, hasSession: boolean, scopes: readonly Scope[] = SCOPES): Scope {
  const choices = hasSession ? scopes : scopes.filter((s) => s !== "session")
  const i = choices.indexOf(scope)
  return choices[(i + 1) % choices.length] ?? choices[0]
}

/** La etiqueta corta de cada período, la que muestra el selector. */
export const SHORT: Record<Period, string> = { "24h": "24 h", "7d": "7 d", "30d": "30 d" }

/** Las celdas llenas de una barra de `width` celdas para una `part` del total (0 a 1): celdas enteras y después el octavo que más se acerca, así una parte chica igual se ve. */
export function barText(part: number, width: number): string {
  if (!(width > 0) || !(part > 0)) return ""
  const eighths = Math.round(Math.min(1, part) * width * 8)
  const whole = Math.floor(eighths / 8)
  const eighth = eighths - whole * 8
  return "█".repeat(whole) + (eighth ? "▏▎▍▌▋▊▉"[eighth - 1] : "")
}

export function visibleTitle(title: string, id: string, hidden: boolean): string {
  return hidden ? hiddenName("conv", id) : title
}

export function visibleProject(name: string, hidden: boolean): string {
  return hidden ? "project" : name
}

const DAY = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" })
const DAY_AND_TIME = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })

/** Las fechas que cubre un report, en la hora local. */
export function formatRange(period: Period, from: number, to: number): string {
  const end = Math.max(from, to - 1)
  const fmt = period === "24h" ? DAY_AND_TIME : DAY
  return fmt.formatRange(new Date(from), new Date(end))
}

/** La línea de teclas que la página muestra al pie: primero lo que cambia la vista, después lo que la recorre. */
export const HELP = "←→ period · s scope · c context · h names · r refresh · Esc back · ↑↓/j/k scroll · pgup/pgdn · home/end"

const ERROR_TEXT: Record<string, string> = {
  db_not_found: "The OpenCode database was not found. Set OPENCODE_DB if it lives elsewhere.",
  db_schema_changed: "OpenCode changed its database and nv1-lens has not caught up.",
  rpc_unavailable: "This terminal cannot reach the server plugin.",
}

/** El texto que la página muestra para un código de error del contrato. */
export function errorText(code: string): string {
  return (Object.hasOwn(ERROR_TEXT, code) ? ERROR_TEXT[code] : undefined) ?? "Something went wrong."
}

/** La parte del prompt servida desde cache: cache read sobre input más cache read. */
export function cacheHit(t: Tokens): number {
  const prompt = t.input + t.cacheRead
  return prompt > 0 ? t.cacheRead / prompt : 0
}

// El mapa es exhaustivo a propósito: si un minor del host suma un bucket, `tsc`
// falla acá y hay que decidir la etiqueta, en vez de mostrarla como un id crudo.
const CONTEXT_LABELS: Record<SessionContextUsageBucketID, string> = {
  reasoning: "reasoning",
  files: "files",
  shell: "shell",
  chat: "chat",
  baseline: "system baseline",
  cm_catalog: "code mode catalog",
  codemode: "codemode",
  media: "media",
  skills: "skills",
  agents_global: "AGENTS.md (global)",
  agents_local: "AGENTS.md (project)",
  mcp: "mcp",
  notices: "notices",
  compaction: "compaction",
  agents: "subagent reports",
}

/** El id de bucket del host como una etiqueta que el lector conoce. */
export function contextLabel(id: string): string {
  return (Object.hasOwn(CONTEXT_LABELS, id) ? CONTEXT_LABELS[id as SessionContextUsageBucketID] : undefined) ?? id.replace(/_/g, " ")
}

type RGB = { readonly r: number; readonly g: number; readonly b: number }
// Las sombras de un hue, la más cercana al 400 vivo primero: lo que el host les da a los nombres de sus agents.
const STEPS = [400, 300, 500, 200, 600, 100, 700, 800, 900]
// Un nombre es texto: por debajo de esto un color se lee mal sobre el fondo.
const READABLE = 3
const light = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const luminance = ({ r, g, b }: RGB) => 0.2126 * light(r) + 0.7152 * light(g) + 0.0722 * light(b)
const contrast = (a: RGB, b: RGB) => {
  const x = luminance(a)
  const y = luminance(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

/** El lugar de un nombre en una paleta de `size` colores: sólo desde el nombre, así el mismo nombre conserva su color en toda tabla y en todo período. */
export function colorIndex(name: string, size: number): number {
  let hash = 0
  for (let i = 0; i < name.length; i++) hash = (Math.imul(hash, 65599) + name.charCodeAt(i)) >>> 0
  return size > 0 ? hash % size : 0
}

/** Entre las sombras de un hue, la más cercana al 400 vivo que mantiene 3:1 sobre `back`: una paleta no se lee igual en claro y en oscuro. `fallback` cuando ninguna lo logra. */
export function shadeOf<C extends RGB>(scale: Readonly<Record<number, C>>, back: RGB, fallback: C): C {
  const step = STEPS.find((s) => scale[s] !== undefined && contrast(scale[s], back) >= READABLE)
  return step === undefined ? fallback : scale[step]
}
