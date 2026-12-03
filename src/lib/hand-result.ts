/** Textos de fin de mano (módulo puro, sin React): qué pasó, quién ganó y con cuántos puntos. */
import type { BonusType, HandResult } from "@/domino/game";

export type HandTone = "win" | "lose" | "draw";
export interface HandSummary {
  title: string;
  detail: string;
  tone: HandTone;
}

export const BONUS_LABELS: Record<BonusType, string> = {
  OPENING_DOUBLE_SIX: "Salida con doble seis",
  PASO_CORRIDO: "Paso corrido",
  CAPICUA: "Capicúa",
};

export const HAND_KIND_LABELS: Record<HandResult["kind"], string> = {
  DOMINO: "Dominó",
  BLOCKED: "Mesa trancada",
  TIE: "Empate",
  TIMEOUT: "Tiempo agotado",
};

const pts = (n: number) => `${n} punto${n === 1 ? "" : "s"}`;

/**
 * @param names nombre de cada asiento (posición = asiento)
 * @param me mi asiento y mi equipo
 */
export function describeHandResult(r: HandResult, me: { seat: number; team: number }, names: string[], numPlayers: 2 | 4): HandSummary {
  const team = numPlayers === 4;
  if (r.winnerTeam === null) return { title: "Mano empatada", detail: "Nadie suma puntos en esta mano.", tone: "draw" };

  const won = r.winnerTeam === me.team;
  const tone: HandTone = won ? "win" : "lose";
  const winnerName = r.winnerSeat === null ? null : (names[r.winnerSeat] ?? "Rival");
  const who = won ? (team ? "Tu equipo" : "Tú") : team ? "El equipo rival" : (winnerName ?? "Tu rival");
  const title = won ? (team ? "¡Ganó tu equipo la mano!" : "¡Ganaste la mano!") : team ? "El equipo rival ganó la mano" : `${winnerName ?? "Tu rival"} ganó la mano`;

  switch (r.kind) {
    case "DOMINO": {
      const maker = r.winnerSeat === me.seat ? "Hiciste dominó" : `${winnerName ?? "Alguien"} hizo dominó`;
      return { title, detail: `${maker} · ${who} suma ${pts(r.points)}.`, tone };
    }
    case "BLOCKED":
      return { title, detail: `La mesa se trancó y ${who.toLowerCase()} tenía menos puntos en fichas · suma ${pts(r.points)}.`, tone };
    case "TIMEOUT":
      return { title, detail: `A un jugador se le acabó el tiempo · ${who.toLowerCase()} suma ${pts(r.points)}.`, tone };
    default:
      return { title, detail: `${who} suma ${pts(r.points)}.`, tone };
  }
}

/** Puntos en fichas de cada equipo (asiento % 2 = equipo). */
export function teamPips(r: HandResult): [number, number] {
  const t: [number, number] = [0, 0];
  r.pipsBySeat.forEach((p, seat) => (t[seat % 2] += p));
  return t;
}

/** El "porqué" con números, para que quien pierde (o gana) entienda qué pasó. */
export function explainHandResult(r: HandResult, me: { seat: number; team: number }, names: string[], numPlayers: 2 | 4): string {
  const t = teamPips(r);
  const mine = t[me.team];
  const theirs = t[me.team === 0 ? 1 : 0];
  const us = numPlayers === 4 ? "Tu equipo" : "Tú";
  const them = numPlayers === 4 ? "el equipo rival" : (names.find((_, s) => s % 2 !== me.team) ?? "tu rival");
  const winner = r.winnerSeat === null ? null : r.winnerSeat === me.seat ? "Tú" : (names[r.winnerSeat] ?? "Un jugador");
  switch (r.kind) {
    case "DOMINO": {
      const lost = r.winnerTeam === me.team ? theirs : mine; // fichas que quedaron al otro equipo
      return `${winner} se quedó sin fichas y cerró la mano. Los puntos de las fichas que le quedaron al otro equipo (${lost}) son los que se suman.`;
    }
    case "BLOCKED":
      return `Ninguno podía jugar y la mesa se trancó. Se cuentan las fichas que quedaron: ${us} ${mine} punto${mine === 1 ? "" : "s"} y ${them} ${theirs}. Gana quien tiene menos, y suma la diferencia entre lo que tenían los demás.`;
    case "TIE":
      return `La mesa se trancó y ambos lados quedaron con ${mine} puntos en fichas: es empate y nadie suma.`;
    default:
      return `A un jugador se le acabó el tiempo de turno, así que su equipo pierde la mano. Suma el otro equipo los puntos de las fichas que quedaron al perdedor.`;
  }
}
