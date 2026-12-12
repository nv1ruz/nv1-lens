import { PERIOD_MS, type Period } from "./contract"

/**
 * El comienzo de un período. "24h" es un día rodante; "7d" y "30d" son días
 * calendario, desde la medianoche local del primer día — la ventana que usa
 * `opencode stats`, así las dos se pueden comparar figura por figura.
 */
export function periodStart(period: Period, now: number): number {
  if (period === "24h") return now - PERIOD_MS["24h"]
  const days = period === "7d" ? 7 : 30
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  start.setDate(start.getDate() - (days - 1))
  return start.getTime()
}
