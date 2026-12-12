// La página /nv1-lens: los squads primero — un agent primario y los agents a los
// que realmente delegó. Cada cifra es el trabajo dentro del período, step por step.
import type { RGBA, ScrollBoxRenderable } from "@opentui/core"
import type { Plugin } from "@opencode/plugin/tui"
import { For, Index, Show, batch, createMemo, createSignal, onMount, type JSX } from "solid-js"
import { PERIODS, sumTokens, type Period, type Report, type Scope, type Tokens } from "../shared/contract"
import { duration, fmt, fmtCompact, pct } from "../shared/format"
import { createLens, errorCode } from "./client"
import { HELP, SHORT, barText, cacheHit, colorIndex, contextLabel, errorText, formatRange, nextPeriod, shadeOf, visibleProject, visibleTitle } from "./view"

type TuiContext = Plugin.Context
type Theme = TuiContext["theme"]

type ContextUsage = {
  estimatedTotal?: number
  buckets?: { id: string; tokens: number }[]
}

// Los colores con los que dibuja la página, todos tomados del tema de la terminal.
type Palette = { base: RGBA; muted: RGBA; accent: RGBA; error: RGBA; border: RGBA; back: RGBA; categorical: Theme["categorical"] }
const paletteOf = (t: Theme): Palette => ({
  base: t.text.base,
  muted: t.text.muted,
  accent: t.markdown.link,
  error: t.text.feedback.error.base,
  border: t.border.base,
  back: t.background.base,
  categorical: t.categorical,
})

const PENDING: Record<Period, string> = {
  "24h": "Reading the last 24 hours…",
  "7d": "Reading the last 7 days…",
  "30d": "Reading the last 30 days…",
}
const MAX_WIDTH = 120

const total = (t: Tokens): number => sumTokens(t)

// Una fila de una tabla: un nombre, sus cifras, y la parte del total que muestra su barra (0 a 1).
type Row = { name: string; parts?: [string, "base" | "muted"][]; figures: string[]; part?: number; color?: RGBA }
const widths = (head: string[], rows: Row[]): number[] => head.slice(1).map((h, i) => Math.max(h.length, ...rows.map((row) => row.figures[i]?.length ?? 0)))

function Bar(props: { p: () => Palette; part: number; cells: number; color: () => RGBA }) {
  const fill = () => barText(props.part, props.cells)
  return (
    <text flexShrink={0} wrapMode="none">
      <span style={{ fg: props.color() }}>{fill()}</span>
      <span style={{ fg: props.p().muted }}>{"·".repeat(Math.max(0, props.cells - [...fill()].length))}</span>
    </text>
  )
}

// `rows` es un accessor: una tabla que cambió después de dibujarse (los nombres que
// una tecla oculta, el context que llega después del report) se vuelve a dibujar.
function Table(props: { p: () => Palette; head: string[]; rows: () => Row[]; empty: string; cells?: number }) {
  const data = createMemo(() => props.rows())
  const w = createMemo(() => widths(props.head, data()))
  const cells = props.cells ?? 0
  const row = (r: Row, tone: "muted" | "base") => {
    const fg = () => (tone === "muted" ? props.p().muted : r.color ?? props.p().base)
    return (
      <box flexDirection="row" columnGap={2}>
        <box flexGrow={1} minWidth={0} overflow="hidden">
          <text wrapMode="none">
            {r.parts ? r.parts.map(([text, partTone]) => <span style={{ fg: partTone === "muted" ? props.p().muted : r.color ?? props.p().base }}>{text}</span>) : <span style={{ fg: fg() }}>{r.name}</span>}
          </text>
        </box>
        {r.figures.map((cell, i) => (
          <text flexShrink={0} wrapMode="none" fg={tone === "muted" ? props.p().muted : props.p().base}>{cell.padStart(w()[i])}</text>
        ))}
        {cells > 0 ? (tone === "base" ? <Bar p={props.p} part={r.part ?? 0} cells={cells} color={fg} /> : <text flexShrink={0} fg={props.p().muted}>{" ".repeat(cells)}</text>) : null}
      </box>
    )
  }
  return (
    <Show when={data().length > 0} fallback={<text fg={props.p().muted}>{props.empty}</text>}>
      <box flexDirection="column">
        {row({ name: props.head[0], figures: props.head.slice(1) }, "muted")}
        <For each={data()}>{(r) => row(r, "base")}</For>
      </box>
    </Show>
  )
}

function Section(props: { p: () => Palette; title: string; children: JSX.Element }) {
  return (
    <box flexDirection="column">
      <box flexDirection="row" alignItems="center" columnGap={1}>
        <text><span style={{ fg: props.p().base, bold: true }}>{props.title}</span></text>
        <box border={["top"]} borderColor={props.p().border} flexGrow={1} />
      </box>
      {props.children}
    </box>
  )
}

function colorOf(p: Palette, name: string): RGBA {
  const hue = p.categorical[colorIndex(name, p.categorical.length)]
  return hue === undefined ? p.base : shadeOf(hue, p.back, p.base)
}

function ContextSection(props: { p: () => Palette; context: () => ContextUsage | null; note: () => string | null }): JSX.Element {
  const estimated = () => props.context()?.estimatedTotal ?? 0
  const rows = createMemo<Row[]>(() => {
    const whole = props.context()?.estimatedTotal ?? 0
    return (props.context()?.buckets ?? [])
      .filter((b) => b.tokens > 0)
      .slice(0, 10)
      .map((b) => ({
        name: contextLabel(b.id),
        figures: [fmtCompact(b.tokens), pct(whole > 0 ? b.tokens / whole : 0)],
        part: whole > 0 ? b.tokens / whole : 0,
        color: colorOf(props.p(), b.id),
      }))
  })
  return (
    <Section p={props.p} title="Context">
      <Show when={estimated() > 0} fallback={<text fg={props.p().muted}>{`Context unavailable for this session.${props.note() ? ` (${props.note()})` : ""}`}</text>}>
        <Table p={props.p} head={["source", "tokens", "share"]} rows={rows} empty="No context measured." cells={8} />
      </Show>
    </Section>
  )
}

function Body(props: { p: () => Palette; r: Report; hidden: () => boolean; context: () => ContextUsage | null; note: () => string | null }): JSX.Element {
  const tokens = props.r.totals.tokens
  const totalTokens = sumTokens(tokens)
  const hit = pct(cacheHit(tokens))
  const squadRows: Row[] = props.r.families.map((f) => ({
    name: f.primary,
    parts: f.children.length > 0 ? [[f.primary, "base"], [`  ← ${f.children.map((c) => c.agent).join(", ")}`, "muted"]] : undefined,
    figures: [fmt(f.sessions), fmt(f.subagents), fmt(f.steps), fmtCompact(total(f.tokens)), pct(cacheHit(f.tokens)), pct(f.share)],
    part: f.share,
    color: colorOf(props.p(), f.primary),
  }))
  const agentRows: Row[] = props.r.byAgent.map((a) => ({
    name: a.agent,
    figures: [fmt(a.sessions), fmt(a.steps), fmtCompact(total(a.tokens)), pct(cacheHit(a.tokens)), pct(a.share)],
    part: a.share,
    color: colorOf(props.p(), a.agent),
  }))
  const modelRows: Row[] = props.r.byModel.map((m) => ({
    name: m.model,
    figures: [fmt(m.sessions), fmt(m.steps), fmtCompact(total(m.tokens)), pct(cacheHit(m.tokens)), pct(m.share)],
    part: m.share,
    color: colorOf(props.p(), m.model),
  }))
  const sessionRows = createMemo<Row[]>(() =>
    props.r.conversations.map((c) => ({
      name: `${visibleTitle(c.title, c.id, props.hidden())} · ${visibleProject(c.project, props.hidden())}`,
      figures: [fmt(c.subagents), fmt(c.steps), duration(c.spanMs), fmtCompact(total(c.tokens)), pct(cacheHit(c.tokens)), pct(c.share)],
      part: c.share,
      color: props.p().accent,
    })),
  )
  const route = props.r.route
  const tokenRows: Row[] = [
    { name: "subagent sessions", figures: [pct(route.childShare)], part: route.childShare, color: props.p().accent },
    { name: "primary sessions", figures: [pct(1 - route.childShare)], part: 1 - route.childShare },
  ]
  const convRows: Row[] = [
    { name: "delegated", figures: [fmt(route.delegated)] },
    { name: "inline", figures: [fmt(route.inline)] },
  ]
  const fanRows: Row[] = [
    { name: "per delegated conversation", figures: [route.delegated > 0 ? route.childrenPerDelegated.toFixed(1) : "—"] },
  ]
  return (
    <box flexDirection="column" gap={1}>
      <text wrapMode="none">
        <span style={{ fg: props.p().base, bold: true }}>{fmtCompact(totalTokens)}</span>
        <span style={{ fg: props.p().muted }}>
          {` tokens · ${fmt(props.r.totals.sessions)} sessions · ${fmt(props.r.totals.subagents)} subagents · ${fmt(props.r.totals.steps)} steps`}
        </span>
      </text>
      <text wrapMode="none" fg={props.p().muted}>
        {`cache hit ${hit} (${fmtCompact(tokens.cacheRead)} read)${tokens.cacheWrite > 0 ? ` · write ${fmtCompact(tokens.cacheWrite)}` : ""} · ${
          props.r.scope === "all" ? "all projects" : props.r.project ? `project ${props.r.project}` : "no project matched this directory · s for all projects"
        } · steps inside the window`}
      </text>

      <Section p={props.p} title="By squad">
        <Table p={props.p} head={["squad", "sessions", "subagents", "steps", "tokens", "cache", "share"]} rows={() => squadRows} empty="No steps in this period." cells={8} />
      </Section>

      <Section p={props.p} title="By agent">
        <Table p={props.p} head={["agent", "sessions", "steps", "tokens", "cache", "share"]} rows={() => agentRows} empty="No steps in this period." cells={8} />
      </Section>

      <Section p={props.p} title="By model">
        <Table p={props.p} head={["model", "sessions", "steps", "tokens", "cache", "share"]} rows={() => modelRows} empty="No steps in this period." cells={8} />
      </Section>

      <Section p={props.p} title="Route">
        <Table p={props.p} head={["tokens", "share"]} rows={() => tokenRows} cells={18} empty="No tokens in this period." />
        <Table p={props.p} head={["conversations", "count"]} rows={() => convRows} empty="No conversations in this period." />
        <Table p={props.p} head={["fan-out", "subagents"]} rows={() => fanRows} empty="Nothing delegated in this period." />
        <Show when={props.r.orphanChildren > 0}>
          <text fg={props.p().muted}>{`${fmt(props.r.orphanChildren)} children whose parent is outside the database`}</text>
        </Show>
      </Section>

      <Section p={props.p} title="Largest sessions">
        <Table p={props.p} head={["session", "subagents", "steps", "span", "tokens", "cache", "share"]} rows={sessionRows} empty="No steps in this period." cells={6} />
      </Section>

      <ContextSection p={props.p} context={props.context} note={props.note} />

      <Section p={props.p} title="What to do">
        <Show when={props.r.recommendations.length > 0} fallback={<text fg={props.p().muted}>Nothing stands out in this period.</text>}>
          <Index each={props.r.recommendations}>
            {(rec) => (
              <text wrapMode="none">
                <span style={{ fg: props.p().base }}>{rec().figure}</span>
                <span style={{ fg: props.p().muted }}>{` — ${rec().advice}`}</span>
              </text>
            )}
          </Index>
        </Show>
      </Section>
    </box>
  )
}

/** `back` es a dónde va Esc: el route del que vino el lector, guardado por el entry del plugin. */
export function SquadsPage(props: { context: TuiContext; back: () => void; sessionId?: string }): JSX.Element {
  const directory = props.context.location?.directory
  const lens = createLens(props.context.client, directory)
  const [period, setPeriod] = createSignal<Period>("24h")
  const [scope, setScope] = createSignal<Scope>("project")
  const [hidden, setHidden] = createSignal(false)
  const [report, setReport] = createSignal<Report | null>(null)
  const [context, setContext] = createSignal<ContextUsage | null>(null)
  const [contextNote, setContextNote] = createSignal<string | null>(null)
  const [code, setCode] = createSignal<string | null>(null)
  const [loading, setLoading] = createSignal(false)
  const palette = createMemo(() => paletteOf(props.context.theme))

  // Sólo la última request puede escribir la página.
  let request = 0
  // El cliente puede contestar el payload envuelto en `data` (el cliente generado
  // lo desenvuelve, uno crudo no): se aceptan las dos formas.
  const toUsage = (value: unknown): ContextUsage | null => {
    const inner = (value as { data?: unknown } | null)?.data ?? value
    if (typeof inner !== "object" || inner === null) return null
    const usage = inner as ContextUsage
    if (typeof usage.estimatedTotal !== "number" && !Array.isArray(usage.buckets)) return null
    return usage
  }
  const loadContext = (r: Report, n: number) => {
    const sessionID = r.conversations[0]?.id
    if (!sessionID) {
      setContextNote("no session to measure")
      return
    }
    try {
      const client = props.context.client as unknown as {
        experimental?: { session?: { contextUsage?: (input: { sessionID: string; topItems?: number }) => Promise<unknown> } } & Record<string, unknown>
      } & Record<string, unknown>
      const usage = client.experimental?.session?.contextUsage
      if (typeof usage !== "function") {
        const where = client.experimental === undefined ? `client keys: ${Object.keys(client).join(", ")}` : `experimental keys: ${Object.keys(client.experimental).join(", ")}`
        setContextNote(`the client has no contextUsage (${where})`)
        return
      }
      usage.call(client.experimental!.session, { sessionID, topItems: 1 }).then(
        (value) => {
          if (n !== request) return
          const parsed = toUsage(value)
          if (parsed === null) {
            const keys = value && typeof value === "object" ? Object.keys(value).join(", ") : String(value)
            setContext(null)
            setContextNote(`unexpected shape: ${keys}`)
            return
          }
          setContext(parsed)
          setContextNote(null)
        },
        (e: unknown) => {
          if (n !== request) return
          setContext(null)
          setContextNote(e instanceof Error ? e.message : String(e))
        },
      )
    } catch (e) {
      setContext(null)
      setContextNote(e instanceof Error ? e.message : String(e))
    }
  }
  const load = (p: Period, s: Scope) => {
    const n = ++request
    batch(() => {
      setLoading(true)
      setReport(null)
      setContext(null)
      setContextNote(null)
      setCode(null)
    })
    lens.report(p, s, directory, props.sessionId).then(
      (value) => {
        if (n !== request) return
        batch(() => {
          setReport(value)
          setLoading(false)
        })
        loadContext(value, n)
      },
      (e: unknown) => {
        if (n !== request) return
        batch(() => {
          setReport(null)
          setCode(errorCode(e))
          setLoading(false)
        })
      },
    )
  }

  const refresh = () => {
    if (!loading()) load(period(), scope())
  }
  const turn = (dir: 1 | -1) => {
    const next = nextPeriod(period(), dir)
    setPeriod(next)
    load(next, scope())
  }
  const toggleScope = () => {
    const next: Scope = scope() === "all" ? "project" : "all"
    setScope(next)
    load(period(), next)
  }

  let scroll: ScrollBoxRenderable | undefined
  const ask = (dir: 1 | -1, scrollBox: (box: ScrollBoxRenderable) => void) => {
    const box = scroll
    if (box && (dir < 0 ? box.scrollTop > 0 : box.scrollTop < box.scrollHeight - box.viewport.height)) scrollBox(box)
  }
  const lineUp = () => ask(-1, (box) => box.scrollBy(-1))
  const lineDown = () => ask(1, (box) => box.scrollBy(1))

  try {
    props.context.keymap.layer(() => ({
      commands: [
        { id: "nv1-lens.prev", title: "previous period", bind: "left", run: () => turn(-1) },
        { id: "nv1-lens.next", title: "next period", bind: "right", run: () => turn(1) },
        { id: "nv1-lens.scope", title: "switch between this project and all projects", bind: "s", run: toggleScope },
        { id: "nv1-lens.hide", title: "hide or show names", bind: "h", run: () => { setHidden((v) => !v) } },
        { id: "nv1-lens.refresh", title: "recalculate", bind: "r", run: refresh },
        { id: "nv1-lens.back", title: "back", bind: "escape", run: () => props.back() },
        { id: "nv1-lens.line.up", title: "scroll up", bind: "up", run: lineUp },
        { id: "nv1-lens.line.down", title: "scroll down", bind: "down", run: lineDown },
        { id: "nv1-lens.page.up", title: "scroll one page up", bind: "pageup", run: () => ask(-1, (box) => box.scrollBy(-1, "viewport")) },
        { id: "nv1-lens.page.down", title: "scroll one page down", bind: "pagedown", run: () => ask(1, (box) => box.scrollBy(1, "viewport")) },
        { id: "nv1-lens.first", title: "scroll to the top", bind: "home", run: () => ask(-1, (box) => box.scrollTo(0)) },
        { id: "nv1-lens.last", title: "scroll to the end", bind: "end", run: () => ask(1, (box) => box.scrollTo(Infinity)) },
        { id: "nv1-lens.k", title: "scroll up", bind: "k", run: lineUp },
        { id: "nv1-lens.j", title: "scroll down", bind: "j", run: lineDown },
      ],
    }))
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e)
    props.context.ui.toast.show({ variant: "error", message: `nv1-lens: the keys of the page could not be registered (${reason})` })
  }

  onMount(() => load(period(), scope()))

  const shown = () => report()
  return (
    <box width="100%" height="100%" flexDirection="column">
      <scrollbox flexGrow={1} minHeight={0} contentOptions={{ alignItems: "center" }} ref={(el: ScrollBoxRenderable) => (scroll = el)}>
        <box width="100%" maxWidth={MAX_WIDTH} flexDirection="column" paddingLeft={2} paddingRight={2} paddingTop={1} paddingBottom={1} gap={1}>
          <box flexDirection="row" justifyContent="space-between" columnGap={2}>
            <text wrapMode="none">
              <span style={{ fg: palette().base, bold: true }}>nv1-lens</span>
              <span style={{ fg: palette().muted }}>{shown() ? ` · ${formatRange(period(), shown()!.from, shown()!.to)}` : ""}</span>
            </text>
            <text flexShrink={0} wrapMode="none">
              <span style={{ fg: palette().muted }}>{"‹ "}</span>
              {PERIODS.map((p) => <span style={p === period() ? { fg: palette().back, bg: palette().base, bold: true } : { fg: palette().muted }}>{` ${SHORT[p]} `}</span>)}
              <span style={{ fg: palette().muted }}>{" ›"}</span>
            </text>
          </box>
          <Show when={code()} fallback={<Show when={shown()} keyed fallback={<text fg={palette().muted}>{PENDING[period()]}</text>}>{(r: Report) => <Body p={palette} r={r} hidden={hidden} context={context} note={contextNote} />}</Show>}>
            {(c: string) => <text fg={palette().error}>{errorText(c)}</text>}
          </Show>
        </box>
      </scrollbox>
      <box flexShrink={0} paddingLeft={2} paddingRight={2} paddingTop={1}>
        <text fg={palette().muted}>{HELP}</text>
      </box>
    </box>
  )
}
