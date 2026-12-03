/**
 * Vista PÚBLICA del estado para un asiento concreto.
 * Es lo único que debe viajar al cliente: nunca las fichas del rival ni el contenido del pozo.
 * (Al terminar la mano sí se revelan las fichas restantes, como en una mesa real.)
 */
import {
  type BonusEvent,
  type HandResult,
  type Move,
  type PlacedTile,
  getTurnInfo,
  teamOf,
} from "./game";
import type { MatchOutcome, MatchState } from "./match";
import type { Tile } from "./tiles";

export interface PublicView {
  mySeat: number;
  myTeam: number;
  numPlayers: 2 | 4;
  rule: "DRAW" | "BLOCK";
  status: MatchState["status"];
  handNumber: number;
  handStatus: "playing" | "finished";
  board: PlacedTile[];
  /** Posición en `board` de la primera ficha jugada (el centro de la mesa), para dibujarla siempre en el mismo sitio. */
  anchor: number;
  myHand: Tile[];
  /** Solo cuántas fichas tiene cada asiento (el propio incluido). */
  tileCounts: number[];
  /** Fichas en el pozo (0 si la regla no usa pozo). */
  boneyardCount: number;
  turn: number;
  isMyTurn: boolean;
  /** Jugadas legales, solo si es mi turno. */
  moves: Move[];
  canDraw: boolean;
  mustPass: boolean;
  scores: [number, number];
  handWins: [number, number];
  bonusEvents: BonusEvent[];
  /** Resultado de la mano (con fichas reveladas) cuando terminó. */
  handResult: HandResult | null;
  outcome: MatchOutcome | null;
}

export function getPublicView(match: MatchState, seat: number): PublicView {
  const h = match.hand;
  const playing = h.status === "playing";
  const info = playing ? getTurnInfo(h) : null;
  const mine = playing && h.turn === seat;
  return {
    mySeat: seat,
    myTeam: teamOf(seat),
    numPlayers: h.numPlayers,
    rule: h.rule,
    status: match.status,
    handNumber: match.handNumber,
    handStatus: h.status,
    board: h.board,
    anchor: h.leftPlays,
    myHand: h.hands[seat],
    tileCounts: h.hands.map((x) => x.length),
    boneyardCount: h.rule === "DRAW" ? h.boneyard.length : 0,
    turn: h.turn,
    isMyTurn: mine,
    moves: mine && info ? info.moves : [],
    canDraw: mine && info ? info.canDraw : false,
    mustPass: mine && info ? info.mustPass : false,
    scores: match.scores,
    handWins: match.handWins,
    bonusEvents: h.bonusEvents,
    handResult: h.result,
    outcome: match.outcome,
  };
}
