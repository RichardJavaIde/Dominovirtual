import { describe, expect, it } from "vitest";
import { isDateRange, rangeStart } from "./date-range";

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
