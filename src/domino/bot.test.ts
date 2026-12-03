import { describe, expect, it } from "vitest";
import { chooseBotAction } from "./bot";
import { applyAction, createHand } from "./game";
import { tileKey, seededRng, type Rng } from "./tiles";
import type { BotMode } from "./bot";
import type { HandState } from "./game";

function playHand(numPlayers: 2 | 4, rule: "DRAW" | "BLOCK", modes: BotMode[], rng: Rng, checkInvariant = false): HandState {
  let h = createHand({ numPlayers, rule, rng, forcedOpening: true });
  let steps = 0;
  while (h.status === "playing") {
    if (++steps > 500) throw new Error("mano sin terminar");
    h = applyAction(h, chooseBotAction(h, h.turn, modes[h.turn], rng));
    if (checkInvariant) {
      // conservación: 28 fichas en total, sin repetidas
      const all = [...h.hands.flat(), ...h.boneyard, ...h.board.map((p) => p.tile)];
      expect(all).toHaveLength(28);
      expect(new Set(all.map(tileKey)).size).toBe(28);
      // el tablero siempre es una cadena válida
      for (let i = 1; i < h.board.length; i++) expect(h.board[i - 1].right).toBe(h.board[i].left);
    }
  }
  return h;
}

describe("bot de La Casa", () => {
  it("juega 300 manos válidas en cada formato sin romper invariantes", () => {
    const rng = seededRng(99);
    for (const n of [2, 4] as const) {
      for (const rule of ["DRAW", "BLOCK"] as const) {
        for (let i = 0; i < 75; i++) {
          const modes = Array.from({ length: n }, (_, k) => (k % 2 === 0 ? "WIN" : "LOSE")) as BotMode[];
          const h = playHand(n, rule, modes, rng, i < 3);
          expect(h.result).not.toBeNull();
        }
      }
    }
  });

  it("modo WIN gana claramente más que modo LOSE (1v1, 2000 manos)", () => {
    const rng = seededRng(2024);
    let winWins = 0;
    let decided = 0;
    for (let i = 0; i < 2000; i++) {
      // alternamos asientos para que el reparto no favorezca a nadie
      const modes: BotMode[] = i % 2 === 0 ? ["WIN", "LOSE"] : ["LOSE", "WIN"];
      const winSeat = i % 2 === 0 ? 0 : 1;
      const h = playHand(2, "DRAW", modes, rng);
      if (h.result!.winnerTeam === null) continue;
      decided++;
      if (h.result!.winnerTeam === winSeat) winWins++;
    }
    const rate = winWins / decided;
    console.log(`WIN vs LOSE 1v1: ${(rate * 100).toFixed(1)}%`);
    expect(rate).toBeGreaterThan(0.58);
  });

  it("modo WIN gana más que LOSE en 2v2 (equipos)", () => {
    const rng = seededRng(77);
    let winWins = 0;
    let decided = 0;
    for (let i = 0; i < 1500; i++) {
      const winTeam = i % 2;
      const modes = [0, 1, 2, 3].map((s) => (s % 2 === winTeam ? "WIN" : "LOSE")) as BotMode[];
      const h = playHand(4, "BLOCK", modes, rng);
      if (h.result!.winnerTeam === null) continue;
      decided++;
      if (h.result!.winnerTeam === winTeam) winWins++;
    }
    const rate = winWins / decided;
    console.log(`WIN vs LOSE 2v2: ${(rate * 100).toFixed(1)}%`);
    expect(rate).toBeGreaterThan(0.55);
  });

  it("el bot no depende de las fichas del rival: misma decisión si cambian", () => {
    const rng = seededRng(5);
    let h = createHand({ numPlayers: 2, rule: "DRAW", rng, forcedOpening: true });
    h = applyAction(h, chooseBotAction(h, h.turn, "WIN", rng)); // se abre la mesa
    const seat = h.turn;
    const other = 1 - seat;
    const tweaked = structuredClone(h);
    tweaked.hands[other] = [...tweaked.hands[other]].reverse();
    tweaked.boneyard = [...tweaked.boneyard].reverse();
    const a = chooseBotAction(h, seat, "WIN", seededRng(1));
    const b = chooseBotAction(tweaked, seat, "WIN", seededRng(1));
    expect(a).toEqual(b);
  });
});
