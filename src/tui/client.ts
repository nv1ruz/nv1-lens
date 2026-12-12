// El cliente que la página /nv1-lens usa para llegar al server plugin por el RPC
// de OpenCode. Cada llamada devuelve la salida en sí; un error se lee con errorCode.
import type { RpcCallOptions, RpcClient } from "@opencode/client"
import { rpcDefinition, type Period, type Report, type Scope } from "../shared/contract"

export type Lens = {
  report(period: Period, scope: Scope, directory: string | undefined, sessionId: string | undefined): Promise<Report>
}

const CODES = new Set(["db_not_found", "db_schema_changed", "rpc_unavailable"])

/** El código de sistema "rpc.unavailable" se lee como el "rpc_unavailable" de la página; cualquier otro código sale tal cual. */
function normalize(code: string): string {
  return code === "rpc.unavailable" ? "rpc_unavailable" : code
}

/** Lee el código de error de toda forma plausible: e.type, e.data.type, el mensaje de un Error cuando es un código, si no "unknown". */
export function errorCode(e: unknown): string {
  const obj = e as { type?: unknown; data?: { type?: unknown } } | null
  if (typeof obj?.type === "string") return normalize(obj.type)
  if (typeof obj?.data?.type === "string") return normalize(obj.data.type)
  if (e instanceof Error && CODES.has(e.message)) return normalize(e.message)
  return "unknown"
}

// El plugin todavía se está cargando cuando el RPC responde rpc.unavailable:
// esperar una vez a que termine la carga y después rendirse.
const RETRY_MS = 300
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const isUnavailable = (e: unknown) => (e as { type?: unknown } | null)?.type === "rpc.unavailable"

/** El cliente del report: arma el input, reintenta una vez si el server todavía no está, y devuelve el Report. */
export function createLens(client: unknown, directory?: string): Lens {
  const invoke = async (input: object): Promise<unknown> => {
    const rpc = (client as { rpc?: unknown } | null)?.rpc
    if (typeof rpc !== "function") throw new Error("rpc_unavailable")
    // El rpc del cliente real es un callable que tiene una propiedad "call" — el
    // método genérico del cliente crudo. Llamarlo en vez del callable cae en
    // /api/rpc/undefined/undefined, así que se aplica el callable mismo con
    // client como this.
    const options = directory ? { location: { directory } } : undefined
    const api = (await Reflect.apply(rpc, client, [rpcDefinition])) as Pick<RpcClient<typeof rpcDefinition, RpcCallOptions>, "report">
    return api.report(input, options)
  }
  const call = async (input: object): Promise<unknown> => {
    try {
      return await invoke(input)
    } catch (e) {
      if (!isUnavailable(e)) throw e
      await sleep(RETRY_MS)
      return await invoke(input)
    }
  }
  return {
    report: (period, scope, directory, sessionId) => {
      const input = { period, scope, ...(directory ? { directory } : {}), ...(sessionId ? { sessionId } : {}) }
      return call(input) as Promise<Report>
    },
  }
}
