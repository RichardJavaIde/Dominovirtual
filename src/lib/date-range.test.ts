import { describe, expect, it } from "vitest";
import { MAX_PERIOD_DAYS, addDays, dayKeyOf, dayStart, formatDay, isDateRange, monthDays, periodPresets, rangeStart, resolvePeriod } from "./date-range";

describe("periodos por día (hora de República Dominicana)", () => {
  it("dayStart: medianoche RD = 04:00 UTC; rechaza fechas inexistentes", () => {
    expect(dayStart("2026-12-01")!.toISOString()).toBe("2026-12-01T04:00:00.000Z");
    expect(dayStart("2026-02-31")).toBeNull();
    expect(dayStart("2026-13-01")).toBeNull();
    expect(dayStart("hola")).toBeNull();
    expect(dayStart(undefined)).toBeNull();
  });
  it("dayKeyOf: a las 03:59 UTC todavía es el día anterior en RD", () => {
    expect(dayKeyOf(Date.UTC(2026, 11, 1, 3, 59))).toBe("2026-11-30");
    expect(dayKeyOf(Date.UTC(2026, 11, 1, 4, 0))).toBe("2026-12-01");
  });
  it("addDays cruza meses y años", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
  it("monthDays: primer y último día (también febrero y diciembre)", () => {
    expect(monthDays("2026-12")).toEqual({ desde: "2026-12-01", hasta: "2026-12-31" });
    expect(monthDays("2028-02")).toEqual({ desde: "2028-02-01", hasta: "2028-02-29" });
    expect(monthDays("2026-13")).toBeNull();
  });
  it("resolvePeriod: un día, varios días y mes entero", () => {
    const one = resolvePeriod({ desde: "2026-12-05" })!;
    expect([one.desde, one.hasta, one.days]).toEqual(["2026-12-05", "2026-12-05", 1]);
    expect(one.from.toISOString()).toBe("2026-12-05T04:00:00.000Z");
    expect(one.to.toISOString()).toBe("2026-12-06T04:00:00.000Z");
    const many = resolvePeriod({ desde: "2026-12-01", hasta: "2026-12-07" })!;
    expect(many.days).toBe(7);
    const month = resolvePeriod({ mes: "2026-12", desde: "2026-01-01" })!; // el mes manda
    expect([month.desde, month.hasta, month.days]).toEqual(["2026-12-01", "2026-12-31", 31]);
  });
  it("resolvePeriod: rango invertido se corrige, sin parámetros = todo, inválidos se ignoran", () => {
    expect(resolvePeriod({ desde: "2026-12-07", hasta: "2026-12-01" })!.desde).toBe("2026-12-01");
    expect(resolvePeriod({})).toBeNull();
    expect(resolvePeriod({ desde: "x", hasta: "y", mes: "z" })).toBeNull();
  });
  it("resolvePeriod: recorta a MAX_PERIOD_DAYS conservando el último día", () => {
    const p = resolvePeriod({ desde: "2020-01-01", hasta: "2026-12-01" })!;
    expect(p.days).toBe(MAX_PERIOD_DAYS);
    expect(p.hasta).toBe("2026-12-01");
    expect(p.clamped).toBe(true);
  });
  it("periodPresets: hoy, ayer, 7 días, este mes y mes pasado", () => {
    const now = Date.UTC(2026, 11, 3, 19, 0); // 3 dic 2026, 15:00 RD
    const p = Object.fromEntries(periodPresets(now).map((x) => [x.label, [x.desde, x.hasta]]));
    expect(p["Hoy"]).toEqual(["2026-12-03", "2026-12-03"]);
    expect(p["Ayer"]).toEqual(["2026-12-02", "2026-12-02"]);
    expect(p["7 días"]).toEqual(["2026-11-27", "2026-12-03"]);
    expect(p["Este mes"]).toEqual(["2026-12-01", "2026-12-03"]);
    expect(p["Mes pasado"]).toEqual(["2026-11-01", "2026-11-30"]);
  });
  it("formatDay", () => expect(formatDay("2026-12-01")).toBe("1 dic 2026"));
});

describe("rangeStart", () => {
  // 2026-12-03 15:00 en RD (UTC−4) = 19:00 UTC
  const now = Date.UTC(2026, 11, 3, 19, 0, 0);

  it("«todo» no tiene límite", () => {
    expect(rangeStart("all", now)).toBeUndefined();
    expect(rangeStart(undefined, now)).toBeUndefined();
  });
  it("«hoy» empieza a la medianoche de República Dominicana (04:00 UTC)", () => {
    expect(rangeStart("today", now)!.toISOString()).toBe("2026-12-03T04:00:00.000Z");
  });
  it("a las 01:00 en RD (05:00 UTC) «hoy» sigue siendo ese mismo día; a las 23:30 del día anterior en RD no", () => {
    expect(rangeStart("today", Date.UTC(2026, 11, 3, 5, 0, 0))!.toISOString()).toBe("2026-12-03T04:00:00.000Z");
    expect(rangeStart("today", Date.UTC(2026, 11, 3, 3, 30, 0))!.toISOString()).toBe("2026-12-02T04:00:00.000Z");
  });
  it("«7 días» y «30 días» restan días exactos", () => {
    expect(now - rangeStart("week", now)!.getTime()).toBe(7 * 86_400_000);
    expect(now - rangeStart("month", now)!.getTime()).toBe(30 * 86_400_000);
  });
  it("isDateRange solo acepta rangos conocidos", () => {
    expect(isDateRange("week")).toBe(true);
    expect(isDateRange("year")).toBe(false);
  });
});
