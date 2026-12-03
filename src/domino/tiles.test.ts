import { describe, expect, it } from "vitest";
import { createTileSet, dealHands, seededRng, shuffle, tileKey } from "./tiles";

describe("fichas", () => {
  it("el juego tiene 28 fichas únicas", () => {
    const set = createTileSet();
    expect(set).toHaveLength(28);
    expect(new Set(set.map(tileKey)).size).toBe(28);
  });

  it("la clave no depende del orden", () => {
    expect(tileKey([5, 2])).toBe(tileKey([2, 5]));
  });

  it("2 jugadores: 7 fichas c/u y 14 en el pozo", () => {
    const { hands, boneyard } = dealHands(2, seededRng(1));
    expect(hands.map((h) => h.length)).toEqual([7, 7]);
    expect(boneyard).toHaveLength(14);
  });

  it("4 jugadores: 7 fichas c/u y pozo vacío, sin fichas repetidas", () => {
    const { hands, boneyard } = dealHands(4, seededRng(2));
    expect(hands.map((h) => h.length)).toEqual([7, 7, 7, 7]);
    expect(boneyard).toHaveLength(0);
    expect(new Set(hands.flat().map(tileKey)).size).toBe(28);
  });

  it("barajar con la misma semilla es reproducible y no pierde fichas", () => {
    const a = shuffle(createTileSet(), seededRng(7));
    const b = shuffle(createTileSet(), seededRng(7));
    expect(a).toEqual(b);
    expect(new Set(a.map(tileKey)).size).toBe(28);
  });
});
