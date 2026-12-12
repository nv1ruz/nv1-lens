// La página /nv1-lens: los squads primero — un agent primario y los agents a los
// que realmente delegó. Cada cifra es el trabajo dentro del período, step por step.
import type { RGBA, ScrollBoxRenderable } from "@opentui/core"
import type { Plugin } from "@opencode/plugin/tui"
import { For, Index, Show, batch, createMemo, createSignal, onMount, type JSX } from "solid-js"
import { PERIODS, sumTokens, type Period, type Report, type Scope, type Tokens } from "../shared/contract"
import { duration, fmt, fmtCompact, pct, plural } from "../shared/format"
import { createLens, errorCode } from "./client"
import { HELP, SHORT, barText, cacheHit, colorIndex, contextLabel, errorText, formatRange, nextPeriod, nextScope, shadeOf, visibleProject, visibleTitle } from "./view"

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

// Una fila de una tabla: un nombre, sus cifras y su parte del total (0 a 1). La
// proporción va en una sola celda al final: la barra y el porcentaje juntos.
type Row = { name: string; glyph?: string; bold?: boolean; figures: string[]; part: number; color?: RGBA }
// El header lleva el nombre de la entidad, las cifras y la proporción: todo menos
// la columna de la barra se paddea con el ancho de sus datos.
const widths = (head: string[], rows: Row[]): number[] => head.slice(1, -1).map((h, i) => Math.max(h.length, ...rows.map((row) => row.figures[i]?.length ?? 0)))

// La proporción de una fila: la barra que la dibuja y el porcentaje que la dice,
// así la cifra y el dibujo no ocupan dos columnas.
function Share(props: { p: () => Palette; part: number; cells: number; color: () => RGBA }) {
  const fill = () => barText(props.part, props.cells)
  return (
    <text flexShrink={0} wrapMode="none">
      <span style={{ fg: props.color() }}>{fill()}</span>
      <span style={{ fg: props.p().muted }}>{"·".repeat(Math.max(0, props.cells - [...fill()].length))}</span>
      <span style={{ fg: props.p().base }}>{pct(props.part).padStart(6)}</span>
    </text>
  )
}

// `rows` es un accessor: una tabla que cambió después de dibujarse (los nombres que
// una tecla oculta, el context que llega después del report) se vuelve a dibujar.
function Table(props: { p: () => Palette; head: string[]; rows: () => Row[]; empty: string; cells?: number }) {
  const data = createMemo(() => props.rows())
  const w = createMemo(() => widths(props.head, data()))
  const cells = props.cells ?? 8
  const row = (r: Row, tone: "head" | "body") => {
    const muted = tone === "head"
    return (
      <box flexDirection="row" columnGap={2}>
        <box flexGrow={1} minWidth={0} overflow="hidden">
          <text wrapMode="none" truncate>
            {r.glyph ? <span style={{ fg: props.p().muted }}>{r.glyph}</span> : null}
            <span style={{ fg: muted ? props.p().muted : r.color ?? props.p().base, bold: r.bold }}>{r.name}</span>
          </text>
        </box>
        {r.figures.map((cell, i) => (
          <text flexShrink={0} wrapMode="none" fg={muted ? props.p().muted : props.p().base}>
            {cell.padStart(w()[i])}
          </text>
        ))}
        {muted ? <text flexShrink={0} wrapMode="none" fg={props.p().muted}>{"share".padStart(cells + 6)}</text> : <Share p={props.p} part={r.part} cells={cells} color={() => r.color ?? props.p().base} />}
      </box>
    )
  }
  return (
    <Show when={data().length > 0} fallback={<text fg={props.p().muted}>{props.empty}</text>}>
      <box flexDirection="column">
        {row({ name: props.head[0], figures: props.head.slice(1, -1), part: 0 }, "head")}
        <For each={data()}>{(r) => row(r, "body")}</For>
      </box>
    </Show>
  )
}

function Section(props: { p: () => Palette; title: string; children: JSX.Element }) {
  return (
    <box flexDirection="column">
      <box flexDirection="row" alignItems="center" columnGap={1}>
        <text flexShrink={1} wrapMode="none" truncate><span style={{ fg: props.p().base, bold: true }}>{props.title}</span></text>
        <box border={["top"]} borderColor={props.p().border} flexGrow={1} />
      </box>
      {props.children}
    </box>
  )
}

// Una métrica del route: una etiqueta fija y su valor. Tres números sueltos no
// son una tabla, y no necesitan tres headers que cambian de significado.
function Metric(props: { p: () => Palette; label: string; value: string }) {
  return (
    <box flexDirection="row" columnGap={2}>
      <text flexShrink={0} wrapMode="none" fg={props.p().muted}>{props.label.padEnd(14)}</text>
      <text wrapMode="none" fg={props.p().base}>{props.value}</text>
    </box>
  )
}

function colorOf(p: Palette, name: string): RGBA {
  const hue = p.categorical[colorIndex(name, p.categorical.length)]
  return hue === undefined ? p.base : shadeOf(hue, p.back, p.base)
}

function ContextSection(props: {
  p: () => Palette
  context: () => ContextUsage | null
  note: () => string | null
  hidden: () => boolean
  largest: () => Report["conversations"][number] | undefined
}): JSX.Element {
  const estimated = () => props.context()?.estimatedTotal ?? 0
  const buckets = () => (props.context()?.buckets ?? []).filter((b) => b.tokens > 0)
  // El context se mide sobre la session más grande del report: el título dice cuál es.
  const title = () => {
    const largest = props.largest()
    if (!largest) return "Context"
    return `Context — ${visibleTitle(largest.title, largest.id, props.hidden())} · ${visibleProject(largest.project, props.hidden())}`
  }
  const rows = createMemo<Row[]>(() => {
    const whole = props.context()?.estimatedTotal ?? 0
    const rows: Row[] = buckets().map((b) => ({
      name: contextLabel(b.id),
      figures: [fmtCompact(b.tokens)],
      part: whole > 0 ? b.tokens / whole : 0,
      color: colorOf(props.p(), b.id),
    }))
    // La sumatoria: el total estimado de la session, que es el denominador de cada share.
    if (whole > 0) rows.push({ name: "total", bold: true, figures: [fmtCompact(whole)], part: 1, color: props.p().muted })
    return rows
  })
  return (
    <Section p={props.p} title={title()}>
      <Show when={estimated() > 0} fallback={<text fg={props.p().muted}>{`Context unavailable.${props.note() ? ` (${props.note()})` : ""}`}</text>}>
        <Table p={props.p} head={["source", "tokens", "share"]} rows={rows} empty="No context measured." cells={8} />
      </Show>
    </Section>
  )
}

function Body(props: { p: () => Palette; r: Report; hidden: () => boolean; context: () => ContextUsage | null; note: () => string | null; contextIndex: () => number }): JSX.Element {
  const tokens = props.r.totals.tokens
  const totalTokens = sumTokens(tokens)
  const shareOfTotal = (t: Tokens) => (totalTokens > 0 ? total(t) / totalTokens : 0)
  // El squad suma sus conversaciones raíz y sus sesiones delegadas; debajo, el
  // primario es una fila más y la suma de las filas da el total del squad.
  const squadRows = (): Row[] =>
    props.r.families.flatMap((f) => {
      const color = colorOf(props.p(), f.primary)
      const own: Row = {
        name: `${f.primary} · own`,
        glyph: f.children.length > 0 ? "├ " : "└ ",
        figures: [fmt(f.own.sessions), fmt(f.own.steps), fmtCompact(total(f.own.tokens)), pct(cacheHit(f.own.tokens))],
        part: f.own.share,
        color,
      }
      const kids: Row[] = f.children.map((c, i) => ({
        name: c.agent,
        glyph: i === f.children.length - 1 ? "└ " : "├ ",
        figures: [fmt(c.sessions), fmt(c.steps), fmtCompact(total(c.tokens)), pct(cacheHit(c.tokens))],
        part: shareOfTotal(c.tokens),
        color: colorOf(props.p(), c.agent),
      }))
      const squad: Row = {
        name: f.primary,
        bold: true,
        figures: [fmt(f.sessions + f.subagents), fmt(f.steps), fmtCompact(total(f.tokens)), pct(cacheHit(f.tokens))],
        part: f.share,
        color,
      }
      return [squad, own, ...kids]
    })
  const projectRows = (): Row[] =>
    props.r.byProject.map((p) => ({
      name: p.project,
      figures: [fmt(p.sessions), fmt(p.steps), fmtCompact(total(p.tokens)), pct(cacheHit(p.tokens))],
      part: shareOfTotal(p.tokens),
      color: colorOf(props.p(), p.project),
    }))
  const modelRows = (): Row[] =>
    props.r.byModel.map((m) => ({
      name: m.model,
      figures: [fmt(m.sessions), fmt(m.steps), fmtCompact(total(m.tokens)), pct(cacheHit(m.tokens))],
      part: shareOfTotal(m.tokens),
      color: colorOf(props.p(), m.model),
    }))
  const sessionRows = createMemo<Row[]>(() =>
    props.r.conversations.map((c) => ({
      name: `${visibleTitle(c.title, c.id, props.hidden())} · ${visibleProject(c.project, props.hidden())}`,
      figures: [fmt(c.subagents), fmt(c.steps), duration(c.spanMs), fmtCompact(total(c.tokens)), pct(cacheHit(c.tokens))],
      part: shareOfTotal(c.tokens),
      color: props.p().accent,
    })),
  )
  const route = props.r.route
  return (
    <box flexDirection="column" gap={1}>
      <box flexDirection="column">
        <text wrapMode="none">
          <span style={{ fg: props.p().base, bold: true }}>{fmtCompact(totalTokens)}</span>
          <span style={{ fg: props.p().muted }}>{" tokens · "}</span>
          <span style={{ fg: props.p().base, bold: true }}>{fmt(props.r.totals.sessions)}</span>
          <span style={{ fg: props.p().muted }}>{` ${plural(props.r.totals.sessions, "session")} · `}</span>
          <span style={{ fg: props.p().base, bold: true }}>{fmt(props.r.totals.subagents)}</span>
          <span style={{ fg: props.p().muted }}>{` ${plural(props.r.totals.subagents, "subagent session")} · `}</span>
          <span style={{ fg: props.p().base, bold: true }}>{fmt(props.r.totals.steps)}</span>
          <span style={{ fg: props.p().muted }}>{` ${plural(props.r.totals.steps, "step")}`}</span>
        </text>
        <text wrapMode="none">
          <span style={{ fg: props.p().base, bold: true }}>{pct(cacheHit(tokens))}</span>
          <span style={{ fg: props.p().muted }}>{" cached ("}</span>
          <span style={{ fg: props.p().base, bold: true }}>{fmtCompact(tokens.cacheRead)}</span>
          <span style={{ fg: props.p().muted }}>{" read) · counts are assistant steps inside the window"}</span>
        </text>
      </box>

      <Section p={props.p} title="What to do">
        <Show when={props.r.recommendations.length > 0} fallback={<text fg={props.p().muted}>Nothing stands out in this period.</text>}>
          <Index each={props.r.recommendations}>
            {(rec) => (
              <text wrapMode="word">
                <span style={{ fg: props.p().base }}>{rec().figure}</span>
                <span style={{ fg: props.p().muted }}>{` — ${rec().advice}`}</span>
              </text>
            )}
          </Index>
        </Show>
      </Section>

      <Section p={props.p} title="By squad">
        <Table p={props.p} head={["squad", "sessions", "steps", "tokens", "cached", "share"]} rows={squadRows} empty="No steps in this period." />
      </Section>

      <Show when={props.r.scope === "all"}>
        <Section p={props.p} title="By project">
          <Table p={props.p} head={["project", "sessions", "steps", "tokens", "cached", "share"]} rows={projectRows} empty="No steps in this period." />
        </Section>
      </Show>

      <Section p={props.p} title="By model">
        <Table p={props.p} head={["model", "sessions", "steps", "tokens", "cached", "share"]} rows={modelRows} empty="No steps in this period." />
      </Section>

      <Section p={props.p} title="Route">
        <Metric p={props.p} label="token split" value={`${pct(route.childShare)} subagent · ${pct(1 - route.childShare)} primary`} />
        <Metric p={props.p} label="sessions" value={`${fmt(route.delegated)} delegated · ${fmt(route.inline)} inline`} />
        <Metric p={props.p} label="fan-out" value={route.delegated > 0 ? `${route.childrenPerDelegated.toFixed(1)} subagents per delegated session` : "—"} />
        <Show when={props.r.orphanChildren > 0}>
          <text fg={props.p().muted}>{`${fmt(props.r.orphanChildren)} children whose parent is outside the database`}</text>
        </Show>
      </Section>

      <Section p={props.p} title="Largest sessions">
        <Table p={props.p} head={["session", "subagents", "steps", "span", "tokens", "cached", "share"]} rows={sessionRows} empty="No steps in this period." cells={6} />
      </Section>

      <ContextSection p={props.p} context={props.context} note={props.note} hidden={props.hidden} largest={() => props.r.conversations[props.contextIndex()]} />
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
  // Cuál de las sessions del report mide la sección de Context: `c` las recorre.
  const [contextIndex, setContextIndex] = createSignal(0)
  const palette = createMemo(() => paletteOf(props.context.theme))

  // Sólo la última request puede escribir la página.
  let request = 0
  // Y la última lectura de context, que se puede pedir sin recargar el report.
  let contextRequest = 0
  // El cliente puede contestar el payload envuelto en `data` (el cliente generado
  // lo desenvuelve, uno crudo no): se aceptan las dos formas.
  const toUsage = (value: unknown): ContextUsage | null => {
    const inner = (value as { data?: unknown } | null)?.data ?? value
    if (typeof inner !== "object" || inner === null) return null
    const usage = inner as ContextUsage
    if (typeof usage.estimatedTotal !== "number" && !Array.isArray(usage.buckets)) return null
    return usage
  }
  const loadContext = (r: Report, index: number) => {
    const n = ++contextRequest
    const sessionID = r.conversations[index]?.id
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
          if (n !== contextRequest) return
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
          if (n !== contextRequest) return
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
          setContextIndex(0)
          setLoading(false)
        })
        loadContext(value, 0)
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
  // La página puede abrirse desde home, sin session: ahí el scope `session` no
  // tiene a qué apuntar y el ciclo lo saltea.
  const hasSession = props.sessionId !== undefined
  const cycleScope = () => {
    const next = nextScope(scope(), hasSession)
    setScope(next)
    load(period(), next)
  }
  // Recorre las sessions que el report trae, de la más grande a la más chica, y
  // vuelve a medir el context de la elegida sin recargar el report.
  const cycleContext = () => {
    const r = report()
    if (!r || r.conversations.length < 2 || loading()) return
    const next = (contextIndex() + 1) % r.conversations.length
    setContextIndex(next)
    setContext(null)
    setContextNote(null)
    loadContext(r, next)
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
        { id: "nv1-lens.scope", title: "switch the scope: this project, this session, all projects", bind: "s", run: cycleScope },
        { id: "nv1-lens.context", title: "measure the context of the next session", bind: "c", run: cycleContext },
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
            <box flexDirection="row" alignItems="center" columnGap={2}>
              <text flexShrink={0} wrapMode="none">
                <span style={{ fg: palette().muted }}>{"[ "}</span>
                <span style={{ fg: palette().base }}>{scope() === "all" ? "all projects" : scope() === "session" ? "this session" : "project"}</span>
                <span style={{ fg: palette().muted }}>{" ]"}</span>
              </text>
              <text flexShrink={0} wrapMode="none">
                <span style={{ fg: palette().muted }}>{"‹ "}</span>
                {PERIODS.map((p) => <span style={p === period() ? { fg: palette().back, bg: palette().base, bold: true } : { fg: palette().muted }}>{` ${SHORT[p]} `}</span>)}
                <span style={{ fg: palette().muted }}>{" ›"}</span>
              </text>
            </box>
          </box>
          <Show when={code()} fallback={<Show when={shown()} keyed fallback={<text fg={palette().muted}>{PENDING[period()]}</text>}>{(r: Report) => <Body p={palette} r={r} hidden={hidden} context={context} note={contextNote} contextIndex={contextIndex} />}</Show>}>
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
