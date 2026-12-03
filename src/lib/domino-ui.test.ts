import { describe, expect, it } from "vitest";
import type { PlacedTile } from "@/domino/game";
import { PIP_LAYOUT, boardEnds, opponentPosition, playableKeys, relativeSeat, sidesOf } from "./domino-ui";

const placed = (a: number, b: number, left = a, right = b): PlacedTile => ({ tile: [a, b], left, right, seat: 0 });

describe("PIP_LAYOUT", () => {
  it("cada cara tiene tantos puntos como su número, sin repetir posición", () => {
    for (let n = 0; n <= 6; n++) {
      expect(PIP_LAYOUT[n]).toHaveLength(n);
      expect(new Set(PIP_LAYOUT[n].map((p) => p.join(","))).size).toBe(n);
    }
  });
  it("todas las caras están dentro de la rejilla 3×3", () => {
    for (const pts of Object.values(PIP_LAYOUT)) for (const [x, y] of pts) expect([x, y].every((v) => v >= 0 && v <= 2)).toBe(true);
  });
});

describe("boardEnds", () => {
  it("mesa vacía: sin extremos", () => expect(boardEnds([])).toBeNull());
  it("toma el valor izquierdo de la primera y el derecho de la última ficha", () => {
    expect(boardEnds([placed(3, 5), placed(5, 2), placed(2, 6)])).toEqual({ left: 3, right: 6 });
    expect(boardEnds([placed(4, 4)])).toEqual({ left: 4, right: 4 });
  });
  it("respeta la orientación ya calculada (ficha girada)", () => {
    expect(boardEnds([placed(1, 6, 6, 1)])).toEqual({ left: 6, right: 1 });
  });
});

describe("sidesOf / playableKeys", () => {
  const moves = [
    { tile: [2, 5] as const, side: "left" as const },
    { tile: [2, 5] as const, side: "right" as const },
    { tile: [0, 3] as const, side: "right" as const },
  ];
  it("devuelve los lados legales de la ficha, sin importar el orden de sus números", () => {
    expect(sidesOf(moves, [5, 2])).toEqual(["left", "right"]);
    expect(sidesOf(moves, [3, 0])).toEqual(["right"]);
    expect(sidesOf(moves, [6, 6])).toEqual([]);
  });
  it("marca como jugables solo las fichas con alguna jugada", () => {
    expect([...playableKeys(moves)].sort()).toEqual(["0-3", "2-5"]);
  });
});

describe("posiciones de los rivales", () => {
  it("relativeSeat cuenta desde mi asiento en el orden del turno", () => {
    expect(relativeSeat(3, 3, 4)).toBe(0);
    expect(relativeSeat(0, 3, 4)).toBe(1);
    expect(relativeSeat(1, 3, 4)).toBe(2);
    expect(relativeSeat(1, 0, 2)).toBe(1);
  });
  it("1 vs 1: el rival siempre está enfrente", () => expect(opponentPosition(1, 2)).toBe("top"));
  it("2 vs 2: izquierda, compañero enfrente y derecha", () => {
    expect([1, 2, 3].map((r) => opponentPosition(r, 4))).toEqual(["left", "top", "right"]);
    expect(opponentPosition(0, 4)).toBeNull();
  });
});
