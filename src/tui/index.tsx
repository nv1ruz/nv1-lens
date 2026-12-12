// La parte de la terminal: la página y el comando que la abre. Cada registro se
// sostiene solo, así uno que falla cuesta un toast y nada más.
import type { Plugin } from "@opencode/plugin/tui"
import { SquadsPage } from "./page"

const ID = "nv1-lens:tui"

type Route = ReturnType<Plugin.Context["ui"]["router"]["current"]>

function register(context: Plugin.Context, what: string, run: () => void) {
  try {
    run()
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e)
    context.ui.toast.show({ variant: "error", message: `nv1-lens: ${what} (${reason})` })
  }
}

const plugin: Plugin.Definition = {
  id: ID,
  async setup(context) {
    // A dónde vuelve Esc: el route en el que estaba el lector cuando el comando
    // abrió la página. Se copia en el acto, porque el router expone un store mutable.
    let origin: Route | undefined
    const back = () => context.ui.router.navigate(origin ?? { type: "home" })
    register(context, "the page could not be registered", () =>
      context.ui.router.register({
        name: "usage",
        render: (input) => {
          const raw = input.data?.sessionId
          const sessionId = typeof raw === "string" && raw.length > 0 ? raw : undefined
          return <SquadsPage context={context} back={back} sessionId={sessionId} />
        },
      }),
    )
    register(context, "the command /nv1-lens could not be registered", () =>
      context.ui.slot({
        append: "app",
        render: () => {
          register(context, "the command /nv1-lens could not be registered", () =>
            // "global": la paleta lista un comando sólo mientras es alcanzable, y la paleta es a su vez un modo.
            context.keymap.layer(() => ({
              mode: "global",
              commands: [
                {
                  id: "nv1-lens.open",
                  title: "Usage stats",
                  description: "Which squad and route spends the tokens, and what to do about it",
                  palette: true,
                  slash: { name: "nv1-lens", aliases: ["usage", "squads"] },
                  run: () => {
                    // Abierta de nuevo desde la página misma: el route del que vino se mantiene.
                    const current = context.ui.router.current()
                    if (current.type === "plugin" && current.id === ID) return
                    origin = { ...current }
                    const sessionId = current.type === "session" ? current.sessionID : undefined
                    context.ui.router.navigate({ type: "plugin", id: ID, name: "usage", data: sessionId ? { sessionId } : undefined })
                  },
                },
              ],
            })),
          )
          return null
        },
      }),
    )
  },
}

export default plugin
