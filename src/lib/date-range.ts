/** Rangos de fecha para filtrar listas (sirve en servidor y en navegador). */
export const DATE_RANGES = { all: "Todo", today: "Hoy", week: "7 días", month: "30 días" } as const;
export type DateRange = keyof typeof DATE_RANGES;
export const isDateRange = (v: string): v is DateRange => v in DATE_RANGES;

const DAY = 86_400_000;
/** República Dominicana es UTC−4 todo el año (sin horario de verano). */
const RD_OFFSET = 4 * 3_600_000;

/** Inicio del día de hoy en República Dominicana. */
function startOfDayRD(now: number) {
  return new Date(Math.floor((now - RD_OFFSET) / DAY) * DAY + RD_OFFSET);
}

/** Desde cuándo cuenta el rango (undefined = sin límite). */
export function rangeStart(range: DateRange | undefined, now = Date.now()): Date | undefined {
  if (range === "today") return startOfDayRD(now);
  if (range === "week") return new Date(now - 7 * DAY);
  if (range === "month") return new Date(now - 30 * DAY);
  return undefined;
}

// ------------------------------------------------- periodos por día (métricas)

/** Máximo de días que se pueden consultar de una vez. */
export const MAX_PERIOD_DAYS = 366;

/** Día de calendario en hora dominicana, «AAAA-MM-DD». */
export type DayKey = string;

/** Día (RD) al que pertenece un instante. */
export const dayKeyOf = (ms: number): DayKey => new Date(ms - RD_OFFSET).toISOString().slice(0, 10);

/** Medianoche RD de ese día como instante UTC; null si el texto no es una fecha real. */
export function dayStart(key: string | undefined): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key ?? "");
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const utc = Date.UTC(y, mo - 1, d);
  const back = new Date(utc);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null; // p. ej. 31 de febrero
  return new Date(utc + RD_OFFSET);
}

export const addDays = (key: DayKey, n: number): DayKey => dayKeyOf(dayStart(key)!.getTime() + n * DAY);

/** Primer y último día de un mes «AAAA-MM»; null si no es válido. */
export function monthDays(mes: string | undefined): { desde: DayKey; hasta: DayKey } | null {
  const m = /^(\d{4})-(\d{2})$/.exec(mes ?? "");
  if (!m) return null;
  const desde = `${m[1]}-${m[2]}-01`;
  if (!dayStart(desde)) return null;
  const next = Number(m[2]) === 12 ? `${Number(m[1]) + 1}-01-01` : `${m[1]}-${String(Number(m[2]) + 1).padStart(2, "0")}-01`;
  return { desde, hasta: addDays(next, -1) };
}

export interface Period {
  /** Primer y último día incluidos. */
  desde: DayKey;
  hasta: DayKey;
  /** Instantes UTC: `from` incluido, `to` excluido (medianoche RD del día siguiente al último). */
  from: Date;
  to: Date;
  days: number;
  /** Se recortó al máximo de días permitido. */
  clamped: boolean;
}

/**
 * Convierte los parámetros de la URL en un periodo. `mes` manda sobre `desde/hasta`.
 * Sin parámetros válidos → null (= todo el tiempo). Si `hasta` es anterior a `desde` se intercambian;
 * si solo viene uno, es un único día.
 */
export function resolvePeriod(p: { desde?: string; hasta?: string; mes?: string }): Period | null {
  let desde: DayKey | undefined;
  let hasta: DayKey | undefined;
  const month = monthDays(p.mes);
  if (month) ({ desde, hasta } = month);
  else {
    const a = dayStart(p.desde) ? p.desde : undefined;
    const b = dayStart(p.hasta) ? p.hasta : undefined;
    desde = a ?? b;
    hasta = b ?? a;
  }
  if (!desde || !hasta) return null;
  if (hasta < desde) [desde, hasta] = [hasta, desde];
  let days = Math.round((dayStart(hasta)!.getTime() - dayStart(desde)!.getTime()) / DAY) + 1;
  let clamped = false;
  if (days > MAX_PERIOD_DAYS) {
    desde = addDays(hasta, -(MAX_PERIOD_DAYS - 1));
    days = MAX_PERIOD_DAYS;
    clamped = true;
  }
  return { desde, hasta, from: dayStart(desde)!, to: dayStart(addDays(hasta, 1))!, days, clamped };
}

/** Atajos del selector, calculados con la fecha de hoy en RD. */
export function periodPresets(now = Date.now()): { label: string; desde: DayKey; hasta: DayKey }[] {
  const today = dayKeyOf(now);
  const thisMonth = monthDays(today.slice(0, 7))!;
  const prevMonth = monthDays(addDays(thisMonth.desde, -1).slice(0, 7))!;
  return [
    { label: "Hoy", desde: today, hasta: today },
    { label: "Ayer", desde: addDays(today, -1), hasta: addDays(today, -1) },
    { label: "7 días", desde: addDays(today, -6), hasta: today },
    { label: "Este mes", desde: thisMonth.desde, hasta: today },
    { label: "Mes pasado", ...prevMonth },
  ];
}

/** «1 dic 2026» a partir de «2026-12-01». */
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
export const formatDay = (key: DayKey) => `${Number(key.slice(8))} ${MONTHS[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`;
