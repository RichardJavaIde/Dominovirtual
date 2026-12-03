import { describe, expect, it } from "vitest";
import { decideHouseMode, playerSlotProbability } from "./quota";
import { seededRng } from "./tiles";

describe("cupo de La Casa", () => {
  it("sin historial suficiente usa el % configurado", () => {
    expect(playerSlotProbability({ rtpPercent: 40, recent: [true, false] })).toBeCloseTo(0.4);
  });

  it("si los jugadores ganaron de más, baja la probabilidad de dejarlos ganar", () => {
    const recent = Array(50).fill(true);
    expect(playerSlotProbability({ rtpPercent: 40, recent })).toBe(0.05);
  });

  it("si los jugadores perdieron de más, sube", () => {
    const recent = Array(50).fill(false);
    expect(playerSlotProbability({ rtpPercent: 40, recent })).toBeCloseTo(0.8);
  });

  it("extremos 0% y 100% se respetan con los topes", () => {
    expect(playerSlotProbability({ rtpPercent: 0, recent: [] })).toBe(0);
    expect(playerSlotProbability({ rtpPercent: 100, recent: [] })).toBe(1);
  });

  it("decideHouseMode reparte según la probabilidad", () => {
    const rng = seededRng(1);
    let lose = 0;
    for (let i = 0; i < 4000; i++) if (decideHouseMode({ rtpPercent: 40, recent: [], rng }) === "LOSE") lose++;
    expect(lose / 4000).toBeGreaterThan(0.37);
    expect(lose / 4000).toBeLessThan(0.43);
  });
});
