/**
 * Partida completa: encadena manos según el objetivo (1 mano, mejor de 3, a 100/200 puntos).
 */
import {
  type Action,
  type BonusConfig,
  type BonusEvent,
  type DominoRule,
  type HandResult,
  type HandState,
  type NumPlayers,
  DominoError,
  NO_BONUSES,
  applyAction,
  createHand,
  timeoutHand,
  nextSeat,
} from "./game";
import { type Rng, defaultRng } from "./tiles";

export type MatchTarget = "ONE_HAND" | "BEST_OF_3" | "POINTS_100" | "POINTS_200";

export interface MatchConfig {
  numPlayers: NumPlayers;
  rule: DominoRule;
  target: MatchTarget;
  bonuses?: BonusConfig;
}

export interface MatchOutcome {
  kind: "WINNER" | "DRAW";
  winnerTeam: number | null;
  reason: "NORMAL" | "FORFEIT";
}

export interface MatchState {
  config: MatchConfig;
  /** between_hands: terminó una mano y falta llamar a startNextHand. */
  status: "playing" | "between_hands" | "finished";
  hand: HandState;
  handNumber: number;
  /** Puntos por equipo (incluye bonos). */
  scores: [number, number];
  /** Manos ganadas por equipo. */
  handWins: [number, number];
  handResults: HandResult[];
  /** Bonos ganados en todas las manos. */
  bonusLog: BonusEvent[];
  nextStarter: number;
  outcome: MatchOutcome | null;
}

const MAX_HANDS = 60; // tope de seguridad contra partidas interminables
const MAX_HANDS_BEST_OF_3 = 5; // si hay empates repetidos, se decide por manos ganadas

export const pointsTarget = (t: MatchTarget): number | null =>
  t === "POINTS_100" ? 100 : t === "POINTS_200" ? 200 : null;

export function createMatch(config: MatchConfig, rng: Rng = defaultRng): MatchState {
  return {
    config,
    status: "playing",
    hand: createHand({
      numPlayers: config.numPlayers,
      rule: config.rule,
      bonuses: config.bonuses ?? NO_BONUSES,
      rng,
      forcedOpening: true,
    }),
    handNumber: 1,
    scores: [0, 0],
    handWins: [0, 0],
    handResults: [],
    bonusLog: [],
    nextStarter: 0,
    outcome: null,
  };
}

export function applyMatchAction(match: MatchState, action: Action): MatchState {
  if (match.status !== "playing") throw new DominoError("La partida no está en juego");
  const m = structuredClone(match) as MatchState;
  m.hand = applyAction(m.hand, action);
  if (m.hand.status === "finished") closeHand(m);
  return m;
}

/** Tiempo de turno agotado: el equipo de ese asiento pierde la mano. */
export function timeoutMatchHand(match: MatchState, seat: number): MatchState {
  if (match.status !== "playing") throw new DominoError("La partida no está en juego");
  const m = structuredClone(match) as MatchState;
  m.hand = timeoutHand(m.hand, seat);
  closeHand(m);
  return m;
}

function closeHand(m: MatchState) {
  const result = m.hand.result!;
  m.handResults.push(result);

  if (result.winnerTeam !== null) {
    m.scores[result.winnerTeam as 0 | 1] += result.points;
    m.handWins[result.winnerTeam as 0 | 1] += 1;
  }
  for (const b of m.hand.bonusEvents) {
    m.scores[b.team as 0 | 1] += b.points;
    m.bonusLog.push(b);
  }

  // Quién sale en la siguiente mano
  m.nextStarter =
    result.winnerSeat !== null ? result.winnerSeat : nextSeat(m.hand.starter, m.config.numPlayers);

  const outcome = evaluateOutcome(m);
  if (outcome) {
    m.status = "finished";
    m.outcome = outcome;
  } else {
    m.status = "between_hands";
  }
}

function evaluateOutcome(m: MatchState): MatchOutcome | null {
  const { target } = m.config;
  const [s0, s1] = m.scores;
  const [w0, w1] = m.handWins;
  const win = (team: number): MatchOutcome => ({ kind: "WINNER", winnerTeam: team, reason: "NORMAL" });
  const draw: MatchOutcome = { kind: "DRAW", winnerTeam: null, reason: "NORMAL" };

  switch (target) {
    case "ONE_HAND": {
      const r = m.handResults[m.handResults.length - 1];
      return r.winnerTeam === null ? draw : win(r.winnerTeam);
    }
    case "BEST_OF_3": {
      if (w0 >= 2 || w1 >= 2) return win(w0 > w1 ? 0 : 1);
      if (m.handResults.length >= MAX_HANDS_BEST_OF_3) return w0 === w1 ? draw : win(w0 > w1 ? 0 : 1);
      return null; // mano empatada o serie en curso
    }
    default: {
      const goal = pointsTarget(target)!;
      if (s0 >= goal || s1 >= goal) {
        if (s0 === s1) return null; // ambos llegan a la meta empatados: se juega otra mano
        return win(s0 > s1 ? 0 : 1);
      }
      if (m.handResults.length >= MAX_HANDS) return s0 === s1 ? draw : win(s0 > s1 ? 0 : 1);
      return null;
    }
  }
}

export function startNextHand(match: MatchState, rng: Rng = defaultRng): MatchState {
  if (match.status !== "between_hands") throw new DominoError("No hay una mano nueva por iniciar");
  const m = structuredClone(match) as MatchState;
  m.hand = createHand({
    numPlayers: m.config.numPlayers,
    rule: m.config.rule,
    bonuses: m.config.bonuses ?? NO_BONUSES,
    rng,
    starter: m.nextStarter,
  });
  m.handNumber += 1;
  m.status = "playing";
  return m;
}

/** Abandono / desconexión vencida: el equipo contrario gana la partida. */
export function forfeitMatch(match: MatchState, losingTeam: number): MatchState {
  if (match.status === "finished") throw new DominoError("La partida ya terminó");
  const m = structuredClone(match) as MatchState;
  m.status = "finished";
  m.outcome = { kind: "WINNER", winnerTeam: 1 - losingTeam, reason: "FORFEIT" };
  return m;
}
