// Los textos de la página: nada de dibujo, nada de SDK.

/** La cifra exacta, con separadores de miles: 986, 12,345. */
export const fmt = (n: number): string => Math.round(n).toLocaleString("en-US")
/** Un cociente como porcentaje con un decimal: 0.9871 devuelve "98.7%". */
export const pct = (share: number): string => `${(100 * share).toFixed(1)}%`

/** El sustantivo en singular cuando la cifra es una: `session`, `sessions`. */
export const plural = (n: number, noun: string): string => `${noun}${Math.abs(n) === 1 ? "" : "s"}`

/** Una cifra con su sustantivo: `1 session`, `2 sessions`. */
export const count = (n: number, noun: string): string => `${fmt(n)} ${plural(n, noun)}`

/** La misma cifra en la forma más corta que sigue siendo legible: 986, 12.4k, 4.1M, 3.2B. */
export function fmtCompact(n: number): string {
  const abs = Math.abs(n)
  const trim = (s: string) => s.replace(/\.0$/, "")
  if (abs >= 1e9) return `${trim((n / 1e9).toFixed(1))}B`
  if (abs >= 1e6) return `${trim((n / 1e6).toFixed(1))}M`
  if (abs >= 1e3) return `${trim((n / 1e3).toFixed(1))}k`
  return fmt(n)
}

const MINUTE = 60_000
const HOUR = 3_600_000
const DAY = 86_400_000

/** Un lapso en la unidad más grande que sigue siendo legible: "3 min", "5 h", "2.4 d". */
export function duration(ms: number): string {
  if (!(ms > 0)) return "0 min"
  if (ms < HOUR) return `${Math.max(1, Math.round(ms / MINUTE))} min`
  if (ms < DAY) return `${Math.round(ms / HOUR)} h`
  return `${(ms / DAY).toFixed(1)} d`
}

/** El nombre que una fila muestra con `h`: un reemplazo corto y estable del real. */
export const hiddenName = (kind: string, id: string): string => `${kind} ${id.slice(-6)}`
