// El entry que OpenCode carga primero: registra el método report sobre el
// servicio compartido. Import del SDK sólo de tipos: nada del SDK corre acá, y el
// módulo no tiene top-level await.
import type { Plugin } from "@opencode/plugin"
import type { RpcHandlers } from "@opencode/plugin/promise/rpc"
import { rpcDefinition, type Period, type Scope } from "../shared/contract"
import { ServiceError, createService } from "./service"

const PERIODS: readonly Period[] = ["24h", "7d", "30d"]
const SCOPES: readonly Scope[] = ["all", "project"]

const periodOf = (input: unknown): Period => PERIODS.find((p) => p === (input as { period?: unknown } | null)?.period) ?? "24h"
const scopeOf = (input: unknown): Scope => SCOPES.find((s) => s === (input as { scope?: unknown } | null)?.scope) ?? "all"
const directoryOf = (input: unknown): string | undefined => {
  const value = (input as { directory?: unknown } | null)?.directory
  return typeof value === "string" && value.trim() !== "" ? value : undefined
}
const sessionIdOf = (input: unknown): string | undefined => {
  const value = (input as { sessionId?: unknown } | null)?.sessionId
  return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined
}

export default {
  id: "nv1-lens",
  async setup(ctx: Plugin.Context) {
    const service = createService()
    const handlers: RpcHandlers<typeof rpcDefinition> = {
      report: async (input, context) => {
        try {
          return await service.report(periodOf(input), scopeOf(input), directoryOf(input), sessionIdOf(input))
        } catch (e) {
          // El `data` del error es `{}`: sin él el host valida `undefined`
          // contra el error declarado y responde rpc.internal.
          if (e instanceof ServiceError) return context.error(e.code, e.message, {})
          throw e
        }
      },
    }
    await ctx.rpc.register(rpcDefinition, handlers)
  },
}
