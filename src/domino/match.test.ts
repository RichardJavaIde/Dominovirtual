import { describe, expect, it } from "vitest";
import { chooseBotAction } from "./bot";
import { type MatchConfig, type MatchState, applyMatchAction, createMatch, forfeitMatch, startNextHand, timeoutMatchHand } from "./match";
import { seededRng } from "./tiles";

/** Juega una partida completa con bots; devuelve el estado final. */
function playMatch(config: MatchConfig, seed: number, modes: ("WIN" | "LOSE")[]): MatchState {
  const rng = seededRng(seed);
  let m = createMatch(config, rng);
  let guard = 0;
  while (m.status !== "finished") {
    if (++guard > 20_000) throw new Error("partida sin terminar");
    if (m.status === "between_hands") {
      m = startNextHand(m, rng);
      continue;
    }
    const seat = m.hand.turn;
    m = applyMatchAction(m, chooseBotAction(m.hand, seat, modes[seat], rng));
  }
  return m;
}

describe("partida completa", () => {
  it("1 mano: termina tras una mano", () => {
    const m = playMatch({ numPlayers: 2, rule: "DRAW", target: "ONE_HAND" }, 11, ["WIN", "LOSE"]);
    expect(m.handResults).toHaveLength(1);
    expect(m.outcome).not.toBeNull();
  });

  it("mejor de 3: gana el primero con 2 manos", () => {
    for (let seed = 0; seed < 30; seed++) {
      const m = playMatch({ numPlayers: 2, rule: "DRAW", target: "BEST_OF_3" }, seed, ["WIN", "WIN"]);
      if (m.outcome!.kind === "WINNER") {
        expect(Math.max(...m.handWins)).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it("a 100 puntos: el ganador llegó a 100", () => {
    for (let seed = 0; seed < 20; seed++) {
      const m = playMatch({ numPlayers: 4, rule: "BLOCK", target: "POINTS_100" }, seed, ["WIN", "WIN", "WIN", "WIN"]);
      if (m.outcome!.kind === "WINNER") {
        expect(m.scores[m.outcome!.winnerTeam!]).toBeGreaterThanOrEqual(100);
      }
    }
  });

  it("el marcador = puntos de las manos + bonos (a 100, 2v2, bonos activos)", () => {
    const cfg: MatchConfig = {
      numPlayers: 4,
      rule: "BLOCK",
      target: "POINTS_100",
      bonuses: { openingDoubleSix: 25, pasoCorrido: 25, capicua: 25 },
    };
    let bonusSeen = 0;
    for (let seed = 0; seed < 40; seed++) {
      const m = playMatch(cfg, seed, ["WIN", "WIN", "WIN", "WIN"]);
      for (const team of [0, 1]) {
        const fromHands = m.handResults.filter((r) => r.winnerTeam === team).reduce((a, r) => a + r.points, 0);
        const fromBonus = m.bonusLog.filter((b) => b.team === team).reduce((a, b) => a + b.points, 0);
        expect(m.scores[team]).toBe(fromHands + fromBonus);
      }
      bonusSeen += m.bonusLog.length;
    }
    expect(bonusSeen).toBeGreaterThan(0); // en 40 partidas aparece al menos un bono
  });

  it("abandono: gana el equipo contrario", () => {
    const m = createMatch({ numPlayers: 2, rule: "DRAW", target: "ONE_HAND" }, seededRng(1));
    const f = forfeitMatch(m, 0);
    expect(f.status).toBe("finished");
    expect(f.outcome).toEqual({ kind: "WINNER", winnerTeam: 1, reason: "FORFEIT" });
  });

  it("no se puede jugar tras terminar", () => {
    const m = playMatch({ numPlayers: 2, rule: "DRAW", target: "ONE_HAND" }, 3, ["WIN", "WIN"]);
    expect(() => applyMatchAction(m, { type: "pass", seat: 0 })).toThrow();
  });

  describe("tiempo de turno agotado", () => {
    it("1 mano: el equipo del jugador pierde y el rival suma sus fichas", () => {
      const m = createMatch({ numPlayers: 2, rule: "DRAW", target: "ONE_HAND" }, seededRng(21));
      const seat = m.hand.turn;
      const loserPips = m.hand.hands[seat].reduce((a, t) => a + t[0] + t[1], 0);
      const r = timeoutMatchHand(m, seat);
      expect(r.status).toBe("finished");
      expect(r.hand.result).toMatchObject({ kind: "TIMEOUT", winnerTeam: 1 - seat, points: loserPips });
      expect(r.outcome).toEqual({ kind: "WINNER", winnerTeam: 1 - seat, reason: "NORMAL" });
    });

    it("2v2: pierde el equipo completo y sale en la siguiente mano quien tenga menos puntos", () => {
      const m = createMatch({ numPlayers: 4, rule: "BLOCK", target: "POINTS_100" }, seededRng(5));
      const seat = m.hand.turn;
      const loserTeam = seat % 2;
      const r = timeoutMatchHand(m, seat);
      expect(r.status).toBe("between_hands");
      expect(r.hand.result!.winnerTeam).toBe(1 - loserTeam);
      const winners = [0, 1, 2, 3].filter((s) => s % 2 !== loserTeam);
      const pips = r.hand.result!.pipsBySeat;
      expect(pips[r.nextStarter]).toBe(Math.min(...winners.map((s) => pips[s])));
      expect(r.scores[1 - loserTeam]).toBeGreaterThan(0);
    });

    it("mejor de 3: una mano perdida por tiempo cuenta como mano ganada del rival", () => {
      const m = createMatch({ numPlayers: 2, rule: "DRAW", target: "BEST_OF_3" }, seededRng(8));
      const r = timeoutMatchHand(m, m.hand.turn);
      expect(r.status).toBe("between_hands");
      expect(r.handWins[1 - (m.hand.turn % 2)]).toBe(1);
    });
  });
});
