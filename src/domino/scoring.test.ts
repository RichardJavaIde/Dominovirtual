import { describe, expect, it } from "vitest";
import { applyAction } from "./game";
import { makeHand } from "./helpers.test-util";
import type { PlacedTile } from "./game";

const board = (l: number, r: number, n = 2): PlacedTile[] =>
  Array.from({ length: n }, (_, i) => ({
    tile: [l, r] as const,
    left: i === 0 ? l : 0,
    right: i === n - 1 ? r : 0,
    seat: 1,
  }));

describe("fin de mano", () => {
  it("dominó 1v1: gana quien se queda sin fichas y suma las fichas del rival", () => {
    const h = makeHand({
      hands: [[[3, 4]], [[5, 5], [1, 2]]],
      board: [{ tile: [4, 4], left: 4, right: 4, seat: 1 }],
    });
    const s = applyAction(h, { type: "play", seat: 0, tile: [3, 4], side: "left" });
    expect(s.status).toBe("finished");
    expect(s.result).toMatchObject({ kind: "DOMINO", winnerSeat: 0, winnerTeam: 0, points: 13 });
  });

  it("dominó 2v2: puntos = fichas de los otros tres jugadores", () => {
    const h = makeHand({
      hands: [[[3, 4]], [[1, 1]], [[2, 2]], [[6, 6]]],
      board: [{ tile: [4, 4], left: 4, right: 4, seat: 1 }],
    });
    const s = applyAction(h, { type: "play", seat: 0, tile: [3, 4], side: "left" });
    expect(s.result).toMatchObject({ winnerTeam: 0, points: 2 + 4 + 12 });
  });

  it("trancado: gana el equipo con menos puntos y se llevan todos los puntos", () => {
    // nadie tiene 0 ni 5 → todos pasan
    const h = makeHand({
      hands: [[[1, 1]], [[2, 2], [3, 3]]],
      board: board(0, 5),
    });
    let s = applyAction(h, { type: "pass", seat: 0 });
    s = applyAction(s, { type: "pass", seat: 1 });
    expect(s.status).toBe("finished");
    expect(s.result).toMatchObject({ kind: "BLOCKED", winnerTeam: 0, winnerSeat: 0, points: 2 + 4 + 6 });
  });

  it("trancado empatado en puntos: TIE sin ganador", () => {
    const h = makeHand({
      hands: [[[1, 1]], [[0, 2]]],
      board: board(4, 5),
    });
    let s = applyAction(h, { type: "pass", seat: 0 });
    s = applyAction(s, { type: "pass", seat: 1 });
    expect(s.result).toMatchObject({ kind: "TIE", winnerTeam: null, points: 0 });
  });

  it("2v2 trancado compara por equipo, no por jugador", () => {
    // equipo 0 (asientos 0 y 2): 1+1 + 6+6 = 14 ; equipo 1 (1 y 3): 2+2 + 2+2 = 8
    const h = makeHand({
      hands: [[[0, 1]], [[1, 1]], [[6, 0]], [[1, 1]]],
      board: board(4, 5),
    });
    // jugadores con fichas: reemplazamos por manos que no encajan en 4 ni 5
    h.hands = [[[1, 1]], [[2, 2]], [[6, 6]], [[2, 2]]];
    let s = h;
    for (let seat = 0; seat < 4; seat++) s = applyAction(s, { type: "pass", seat });
    expect(s.result).toMatchObject({ kind: "BLOCKED", winnerTeam: 1 });
  });
});

describe("bonos configurables", () => {
  const bonuses = { openingDoubleSix: 10, pasoCorrido: 15, capicua: 20 };

  it("abrir la primera mano con el doble 6", () => {
    const h = makeHand({ hands: [[[6, 6], [1, 2]], [[3, 3]]], openingTile: [6, 6], bonuses });
    const s = applyAction(h, { type: "play", seat: 0, tile: [6, 6] });
    expect(s.bonusEvents).toEqual([{ seat: 0, team: 0, type: "OPENING_DOUBLE_SIX", points: 10 }]);
  });

  it("capicúa: ganar con una ficha que encaja en ambos extremos", () => {
    const h = makeHand({
      hands: [[[3, 5]], [[1, 1]]],
      board: [
        { tile: [3, 4], left: 3, right: 4, seat: 1 },
        { tile: [4, 3], left: 4, right: 3, seat: 1 },
      ],
      bonuses,
    });
    const s = applyAction(h, { type: "play", seat: 0, tile: [3, 5], side: "left" });
    expect(s.bonusEvents.map((b) => b.type)).toEqual(["CAPICUA"]);
  });

  it("sin capicúa si la ficha solo encaja en un extremo", () => {
    const h = makeHand({
      hands: [[[3, 5]], [[1, 1]]],
      board: [
        { tile: [3, 4], left: 3, right: 4, seat: 1 },
        { tile: [4, 6], left: 4, right: 6, seat: 1 },
      ],
      bonuses,
    });
    const s = applyAction(h, { type: "play", seat: 0, tile: [3, 5], side: "left" });
    expect(s.bonusEvents).toEqual([]);
  });

  it("capicúa con extremos distintos: la ficha es justo la que une ambos (3 … 5 con 3-5)", () => {
    const h = makeHand({
      hands: [[[3, 5]], [[1, 1]]],
      board: [
        { tile: [3, 4], left: 3, right: 4, seat: 1 },
        { tile: [4, 5], left: 4, right: 5, seat: 1 },
      ],
      bonuses,
    });
    const s = applyAction(h, { type: "play", seat: 0, tile: [3, 5], side: "left" });
    expect(s.bonusEvents.map((b) => b.type)).toEqual(["CAPICUA"]);
  });

  it("sin capicúa si no es la última ficha", () => {
    const h = makeHand({
      hands: [[[3, 5], [1, 2]], [[1, 1]]],
      board: [
        { tile: [3, 4], left: 3, right: 4, seat: 1 },
        { tile: [4, 3], left: 4, right: 3, seat: 1 },
      ],
      bonuses,
    });
    const s = applyAction(h, { type: "play", seat: 0, tile: [3, 5], side: "left" });
    expect(s.bonusEvents).toEqual([]);
  });

  it("paso corrido: juega, todos pasan y vuelve a jugar él", () => {
    const h = makeHand({
      hands: [[[1, 2], [2, 2], [2, 6]], [[0, 0]], [[0, 0]], [[0, 0]]],
      board: [{ tile: [1, 3], left: 1, right: 3, seat: 1 }],
      bonuses,
    });
    // 0 juega 1-2 a la izquierda → extremos 2 y 3 ; 1,2,3 no tienen ni 2 ni 3 → pasan
    let s = applyAction(h, { type: "play", seat: 0, tile: [1, 2], side: "left" });
    for (const seat of [1, 2, 3]) s = applyAction(s, { type: "pass", seat });
    expect(s.turn).toBe(0);
    s = applyAction(s, { type: "play", seat: 0, tile: [2, 2], side: "left" });
    expect(s.bonusEvents).toEqual([{ seat: 0, team: 0, type: "PASO_CORRIDO", points: 15 }]);
  });
});
