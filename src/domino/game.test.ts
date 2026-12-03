import { describe, expect, it } from "vitest";
import {
  DominoError,
  applyAction,
  createHand,
  findOpening,
  getTurnInfo,
  legalMoves,
} from "./game";
import { makeHand } from "./helpers.test-util";
import { seededRng, tileKey } from "./tiles";

describe("apertura", () => {
  it("abre quien tiene el doble más alto y debe usar esa ficha", () => {
    const h = createHand({ numPlayers: 4, rule: "BLOCK", rng: seededRng(3), forcedOpening: true });
    expect(h.openingTile).not.toBeNull();
    expect(h.turn).toBe(findOpening(h.hands).seat);
    const moves = legalMoves(h, h.turn);
    expect(moves).toHaveLength(1);
    expect(tileKey(moves[0].tile)).toBe(tileKey(h.openingTile!));
  });

  it("con 4 jugadores el 6-6 siempre está repartido y abre", () => {
    for (let seed = 0; seed < 20; seed++) {
      const h = createHand({ numPlayers: 4, rule: "BLOCK", rng: seededRng(seed), forcedOpening: true });
      expect(tileKey(h.openingTile!)).toBe("6-6");
    }
  });

  it("no deja abrir con otra ficha", () => {
    const h = makeHand({ hands: [[[6, 6], [1, 2]], [[3, 3], [4, 5]]], openingTile: [6, 6] });
    expect(() => applyAction(h, { type: "play", seat: 0, tile: [1, 2] })).toThrow(DominoError);
  });
});

describe("jugadas", () => {
  const base = () =>
    makeHand({
      hands: [[[2, 3], [5, 5], [0, 1]], [[3, 4], [6, 6], [1, 1]]],
      board: [{ tile: [2, 4], left: 2, right: 4, seat: 1 }],
      turn: 0,
    });

  it("lista solo jugadas que encajan", () => {
    const moves = legalMoves(base(), 0).map((m) => `${tileKey(m.tile)}@${m.side}`);
    expect(moves).toEqual(["2-3@left"]);
  });

  it("orienta la ficha y actualiza los extremos", () => {
    const s = applyAction(base(), { type: "play", seat: 0, tile: [2, 3], side: "left" });
    expect(s.board[0].left).toBe(3);
    expect(s.board[0].right).toBe(2);
    expect(s.board).toHaveLength(2);
    expect(s.turn).toBe(1);
  });

  it("rechaza ficha ajena, jugada ilegal y turno incorrecto", () => {
    const b = base();
    expect(() => applyAction(b, { type: "play", seat: 0, tile: [6, 6] })).toThrow("No tienes");
    expect(() => applyAction(b, { type: "play", seat: 0, tile: [5, 5] })).toThrow("no encaja");
    expect(() => applyAction(b, { type: "play", seat: 1, tile: [3, 4], side: "right" })).toThrow("turno");
  });

  it("exige el lado cuando la ficha encaja en ambos extremos distintos", () => {
    const h = makeHand({
      hands: [[[2, 4], [0, 0]], [[1, 1], [6, 6]]],
      board: [
        { tile: [2, 3], left: 2, right: 3, seat: 1 },
        { tile: [3, 4], left: 3, right: 4, seat: 1 },
      ],
    });
    expect(() => applyAction(h, { type: "play", seat: 0, tile: [2, 4] })).toThrow("lado");
  });

  it("no muta el estado original", () => {
    const b = base();
    const copy = structuredClone(b);
    applyAction(b, { type: "play", seat: 0, tile: [2, 3], side: "left" });
    expect(b).toEqual(copy);
  });
});

describe("pozo y pases", () => {
  it("DRAW: sin jugada hay que robar; no se puede pasar con pozo", () => {
    const h = makeHand({
      rule: "DRAW",
      hands: [[[0, 0]], [[1, 1], [6, 6]]],
      boneyard: [[2, 2], [4, 6]],
      board: [{ tile: [3, 5], left: 3, right: 5, seat: 1 }],
      turn: 0,
    });
    const info = getTurnInfo(h);
    expect(info.canDraw).toBe(true);
    expect(info.mustPass).toBe(false);
    expect(() => applyAction(h, { type: "pass", seat: 0 })).toThrow("robar");
    const s = applyAction(h, { type: "draw", seat: 0 });
    expect(s.hands[0]).toHaveLength(2);
    expect(s.turn).toBe(0); // sigue siendo su turno
    expect(s.boneyard).toHaveLength(1);
  });

  it("con pozo vacío debe pasar", () => {
    const h = makeHand({
      rule: "DRAW",
      hands: [[[0, 0]], [[1, 1], [6, 6]]],
      boneyard: [],
      board: [{ tile: [3, 5], left: 3, right: 5, seat: 1 }],
    });
    expect(getTurnInfo(h).mustPass).toBe(true);
    expect(applyAction(h, { type: "pass", seat: 0 }).turn).toBe(1);
  });

  it("BLOCK: no se puede robar aunque queden fichas sin repartir", () => {
    const h = makeHand({
      rule: "BLOCK",
      hands: [[[0, 0]], [[1, 1]]],
      boneyard: [[2, 2]],
      board: [{ tile: [3, 5], left: 3, right: 5, seat: 1 }],
    });
    expect(() => applyAction(h, { type: "draw", seat: 0 })).toThrow("pozo");
  });

  it("no se puede pasar teniendo jugada", () => {
    const h = makeHand({
      hands: [[[3, 3]], [[1, 1]]],
      board: [{ tile: [3, 5], left: 3, right: 5, seat: 1 }],
    });
    expect(() => applyAction(h, { type: "pass", seat: 0 })).toThrow("jugada");
  });
});

describe("anchor / leftPlays: posición de la ficha central", () => {
  it("cuenta las fichas puestas por la izquierda y el centro queda en board[leftPlays]", () => {
    let s = makeHand({ hands: [[[3, 3], [3, 1], [3, 5]], [[3, 2], [1, 4], [5, 6]]] });
    s = applyAction(s, { type: "play", seat: 0, tile: [3, 3] });
    expect(s.leftPlays).toBe(0);
    s = applyAction(s, { type: "play", seat: 1, tile: [3, 2], side: "left" }); // se pone a la izquierda
    expect(s.leftPlays).toBe(1);
    s = applyAction(s, { type: "play", seat: 0, tile: [3, 1], side: "right" }); // a la derecha: no cambia
    expect(s.leftPlays).toBe(1);
    expect(s.board.map((p) => tileKey(p.tile))[s.leftPlays]).toBe("3-3"); // la primera ficha jugada
  });
});
