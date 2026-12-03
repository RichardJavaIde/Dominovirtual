/** Rangos de fecha para filtrar listas (sirve en servidor y en navegador). */
export const DATE_RANGES = { all: "Todo", today: "Hoy", week: "7 días", month: "30 días" } as const;
export type DateRange = keyof typeof DATE_RANGES;
export const isDateRange = (v: string): v is DateRange => v in DATE_RANGES;

/** Inicio del día de hoy en República Dominicana (UTC−4, sin horario de verano). */
function startOfDayRD(now: number) {
  const off = 4 * 3_600_000;
  return new Date(Math.floor((now - off) / 86_400_000) * 86_400_000 + off);
}

/** Desde cuándo cuenta el rango (undefined = sin límite). */
export function rangeStart(range: DateRange | undefined, now = Date.now()): Date | undefined {
  if (range === "today") return startOfDayRD(now);
  if (range === "week") return new Date(now - 7 * 86_400_000);
  if (range === "month") return new Date(now - 30 * 86_400_000);
  return undefined;
}
