import { describe, expect, it } from "vitest";
import type { HandResult } from "@/domino/game";
import { BONUS_LABELS, describeHandResult } from "./hand-result";

const base = { pipsBySeat: [0, 12], remainingHands: [[], [[6, 6]]] } as Pick<HandResult, "pipsBySeat" | "remainingHands">;
const res = (o: Partial<HandResult>): HandResult => ({ kind: "DOMINO", winnerSeat: 0, winnerTeam: 0, points: 12, ...base, ...o });
const names = ["Ana", "La Casa"];

describe("describeHandResult 1 vs 1", () => {
  it("dominó mío: gano", () => {
    const s = describeHandResult(res({}), { seat: 0, team: 0 }, names, 2);
    expect(s.tone).toBe("win");
    expect(s.title).toBe("¡Ganaste la mano!");
    expect(s.detail).toContain("Hiciste dominó");
    expect(s.detail).toContain("12 puntos");
  });
  it("dominó del rival: pierdo y se dice quién", () => {
    const s = describeHandResult(res({ winnerSeat: 1, winnerTeam: 1 }), { seat: 0, team: 0 }, names, 2);
    expect(s.tone).toBe("lose");
    expect(s.title).toBe("La Casa ganó la mano");
    expect(s.detail).toContain("La Casa hizo dominó");
  });
  it("mesa trancada", () => {
    const s = describeHandResult(res({ kind: "BLOCKED", points: 1 }), { seat: 0, team: 0 }, names, 2);
    expect(s.detail).toContain("trancó");
    expect(s.detail).toContain("1 punto."); // singular
  });
  it("tiempo agotado", () => {
    const s = describeHandResult(res({ kind: "TIMEOUT", winnerSeat: null, winnerTeam: 1, points: 5 }), { seat: 0, team: 0 }, names, 2);
    expect(s.tone).toBe("lose");
    expect(s.detail).toContain("acabó el tiempo");
  });
  it("empate: nadie suma", () => {
    const s = describeHandResult(res({ kind: "TIE", winnerSeat: null, winnerTeam: null, points: 0 }), { seat: 0, team: 0 }, names, 2);
    expect(s).toMatchObject({ tone: "draw", title: "Mano empatada" });
  });
});

describe("describeHandResult 2 vs 2", () => {
  const n4 = ["Ana", "Beto", "Cami", "Dani"];
  it("habla de equipos, no de personas", () => {
    const win = describeHandResult(res({ winnerSeat: 2, winnerTeam: 0 }), { seat: 0, team: 0 }, n4, 4);
    expect(win.title).toBe("¡Ganó tu equipo la mano!");
    expect(win.detail).toContain("Cami hizo dominó");
    const lose = describeHandResult(res({ winnerSeat: 1, winnerTeam: 1 }), { seat: 0, team: 0 }, n4, 4);
    expect(lose.title).toBe("El equipo rival ganó la mano");
  });
});

describe("BONUS_LABELS", () => {
  it("cubre los tres bonos del motor", () => expect(Object.keys(BONUS_LABELS).sort()).toEqual(["CAPICUA", "OPENING_DOUBLE_SIX", "PASO_CORRIDO"]));
});
