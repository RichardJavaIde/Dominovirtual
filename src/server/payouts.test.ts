import { Prisma } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { computeFee, splitEvenly, splitPvpPayout } from "./payouts";

const D = (x: string | number) => new Prisma.Decimal(x);

describe("comisión y reparto PvP", () => {
  it("2% de 10 = 0.20 y el ganador recibe 9.80", () => {
    const { fee, shares } = splitPvpPayout(D(10), D(2), 1);
    expect(fee.toString()).toBe("0.2");
    expect(shares[0].net.toString()).toBe("9.8");
    expect(shares[0].gross.toString()).toBe("10");
  });

  it("redondea la comisión a 2 decimales (half-up)", () => {
    expect(computeFee(D("7.50"), D(2)).toString()).toBe("0.15");
    expect(computeFee(D("0.25"), D(2)).toString()).toBe("0.01"); // 0.005 → 0.01
    expect(computeFee(D("1.01"), D(2)).toString()).toBe("0.02"); // 0.0202 → 0.02
  });

  it("comisión 0% no retiene nada", () => {
    const { fee, shares } = splitPvpPayout(D(10), D(0), 1);
    expect(fee.toString()).toBe("0");
    expect(shares[0].net.toString()).toBe("10");
  });

  it("2v2: dos ganadores, la suma de netos + comisión = pozo exacto", () => {
    for (const bet of ["0.01", "0.03", "1", "2.50", "3.33", "7"]) {
      const pot = D(bet).mul(4);
      const { fee, shares } = splitPvpPayout(pot, D(2), 2);
      const net = shares.reduce((a, s) => a.plus(s.net), D(0));
      const gross = shares.reduce((a, s) => a.plus(s.gross), D(0));
      expect(gross.equals(pot)).toBe(true);
      expect(net.plus(fee).equals(pot)).toBe(true);
      shares.forEach((s) => expect(s.net.decimalPlaces()).toBeLessThanOrEqual(2));
    }
  });

  it("splitEvenly no pierde céntimos", () => {
    const parts = splitEvenly(D("0.05"), 2);
    expect(parts.map(String)).toEqual(["0.03", "0.02"]);
  });
});
