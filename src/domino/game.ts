/**
 * Motor de UNA mano de dominó (2 o 4 asientos).
 *
 * - Asientos 0..n-1 en sentido de turno. Equipo = asiento % 2
 *   (2 jugadores: equipos 0 y 1; 4 jugadores: {0,2} vs {1,3}).
 * - Las funciones NO mutan el estado recibido: devuelven uno nuevo.
 */
import { type Rng, type Tile, dealHands, defaultRng, hasNumber, isDouble, pips, sameTile, tileKey } from "./tiles";

export type DominoRule = "DRAW" | "BLOCK"; // DRAW = con pozo, BLOCK = sin pozo (dominicano)
export type NumPlayers = 2 | 4;
export type Side = "left" | "right";

/** Puntos extra configurables (0 = desactivado). */
export interface BonusConfig {
  /** Abrir la primera mano con el doble 6. */
  openingDoubleSix: number;
  /** "Paso corrido": un jugador juega y todos los demás pasan, volviendo a jugar él. */
  pasoCorrido: number;
  /** Capicúa: ganar con una ficha que encaja en ambos extremos del tablero. */
  capicua: number;
}
export const NO_BONUSES: BonusConfig = { openingDoubleSix: 0, pasoCorrido: 0, capicua: 0 };

export interface PlacedTile {
  tile: Tile;
  /** Valor visible a la izquierda / derecha, ya orientado. */
  left: number;
  right: number;
  seat: number;
}

export type Action =
  | { type: "play"; seat: number; tile: Tile; side?: Side }
  | { type: "draw"; seat: number }
  | { type: "pass"; seat: number };

export interface Move {
  tile: Tile;
  side: Side;
}

export type BonusType = "OPENING_DOUBLE_SIX" | "PASO_CORRIDO" | "CAPICUA";
export interface BonusEvent {
  seat: number;
  team: number;
  type: BonusType;
  points: number;
}

/** Registro de un pase/robo: sirve para deducir qué números NO tiene ese jugador. */
export interface PassRecord {
  seat: number;
  left: number;
  right: number;
}

export interface HandResult {
  kind: "DOMINO" | "BLOCKED" | "TIE" | "TIMEOUT";
  winnerSeat: number | null;
  winnerTeam: number | null;
  /** Puntos base de la mano para el equipo ganador (sin bonos). */
  points: number;
  /** Suma de puntos que quedó en la mano de cada asiento. */
  pipsBySeat: number[];
  /** Fichas que quedaron en cada mano (se revelan al terminar). */
  remainingHands: Tile[][];
}

export interface HandState {
  numPlayers: NumPlayers;
  rule: DominoRule;
  bonuses: BonusConfig;
  hands: Tile[][];
  boneyard: Tile[];
  board: PlacedTile[];
  /** Cuántas fichas se pusieron por la izquierda: es la posición, dentro de `board`, de la primera ficha jugada (el centro de la mesa). */
  leftPlays: number;
  turn: number;
  starter: number;
  /** Ficha obligatoria para abrir (solo en la primera mano del match). */
  openingTile: Tile | null;
  lastPlaySeat: number | null;
  consecutivePasses: number;
  passesSinceLastPlay: number;
  passes: PassRecord[];
  bonusEvents: BonusEvent[];
  status: "playing" | "finished";
  result: HandResult | null;
}

export class DominoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DominoError";
  }
}

export const teamOf = (seat: number) => seat % 2;
export const nextSeat = (seat: number, n: number) => (seat + 1) % n;

// ---------------------------------------------------------------- creación

/** Quién abre la primera mano: el que tenga el doble más alto (el 6-6 si está repartido). */
export function findOpening(hands: readonly (readonly Tile[])[]): { seat: number; tile: Tile } {
  let best: { seat: number; tile: Tile } | null = null;
  const score = (t: Tile) => (isDouble(t) ? 100 : 0) + pips(t) * 2 + Math.max(t[0], t[1]) / 10;
  hands.forEach((hand, seat) => {
    for (const tile of hand) {
      if (!best || score(tile) > score(best.tile)) best = { seat, tile };
    }
  });
  return best!;
}

export interface CreateHandOptions {
  numPlayers: NumPlayers;
  rule: DominoRule;
  bonuses?: BonusConfig;
  rng?: Rng;
  /** Primera mano: abre quien tenga el doble más alto, con esa ficha. */
  forcedOpening?: boolean;
  /** Manos siguientes: quién sale (con cualquier ficha). */
  starter?: number;
}

export function createHand(opts: CreateHandOptions): HandState {
  const { hands, boneyard } = dealHands(opts.numPlayers, opts.rng ?? defaultRng);
  let starter = opts.starter ?? 0;
  let openingTile: Tile | null = null;
  if (opts.forcedOpening) {
    const o = findOpening(hands);
    starter = o.seat;
    openingTile = o.tile;
  }
  return {
    numPlayers: opts.numPlayers,
    rule: opts.rule,
    bonuses: opts.bonuses ?? NO_BONUSES,
    hands,
    boneyard,
    board: [],
    leftPlays: 0,
    turn: starter,
    starter,
    openingTile,
    lastPlaySeat: null,
    consecutivePasses: 0,
    passesSinceLastPlay: 0,
    passes: [],
    bonusEvents: [],
    status: "playing",
    result: null,
  };
}

// ----------------------------------------------------------------- consultas

export const leftEnd = (s: HandState): number | null => (s.board.length ? s.board[0].left : null);
export const rightEnd = (s: HandState): number | null =>
  s.board.length ? s.board[s.board.length - 1].right : null;

export function legalMoves(state: HandState, seat: number): Move[] {
  if (state.status !== "playing") return [];
  const hand = state.hands[seat];
  if (state.board.length === 0) {
    const open = state.openingTile;
    const tiles = open ? hand.filter((t) => sameTile(t, open)) : hand;
    return tiles.map((tile) => ({ tile, side: "right" as Side }));
  }
  const l = leftEnd(state)!;
  const r = rightEnd(state)!;
  const moves: Move[] = [];
  for (const tile of hand) {
    if (hasNumber(tile, l)) moves.push({ tile, side: "left" });
    if (hasNumber(tile, r)) moves.push({ tile, side: "right" });
  }
  return moves;
}

export const canDraw = (s: HandState) => s.rule === "DRAW" && s.boneyard.length > 0;

export interface TurnInfo {
  seat: number;
  moves: Move[];
  canDraw: boolean;
  mustPass: boolean;
}

/** Qué puede hacer el jugador en turno. `mustPass`: sin jugadas y sin pozo → debe pasar. */
export function getTurnInfo(state: HandState): TurnInfo {
  const moves = legalMoves(state, state.turn);
  const draw = moves.length === 0 && canDraw(state);
  return { seat: state.turn, moves, canDraw: draw, mustPass: moves.length === 0 && !draw };
}

/** Cuántas fichas de ese número hay ya en la mesa (máximo 7). */
export function countOnBoard(board: readonly PlacedTile[], n: number): number {
  let c = 0;
  for (const p of board) if (hasNumber(p.tile, n)) c++;
  return c;
}

// ------------------------------------------------------------------ acciones

export function applyAction(state: HandState, action: Action): HandState {
  if (state.status !== "playing") throw new DominoError("La mano ya terminó");
  if (action.seat !== state.turn) throw new DominoError("No es tu turno");
  const s = structuredClone(state) as HandState;
  switch (action.type) {
    case "play":
      return doPlay(s, action.seat, action.tile, action.side);
    case "draw":
      return doDraw(s, action.seat);
    case "pass":
      return doPass(s, action.seat);
  }
}

function addBonus(s: HandState, seat: number, type: BonusType, points: number) {
  if (points > 0) s.bonusEvents.push({ seat, team: teamOf(seat), type, points });
}

function doPlay(s: HandState, seat: number, tile: Tile, side?: Side): HandState {
  const hand = s.hands[seat];
  const idx = hand.findIndex((t) => sameTile(t, tile));
  if (idx < 0) throw new DominoError("No tienes esa ficha");
  const mine = hand[idx];

  let placed: PlacedTile;
  if (s.board.length === 0) {
    if (s.openingTile && !sameTile(mine, s.openingTile)) {
      throw new DominoError(`La mano debe abrirse con ${tileKey(s.openingTile)}`);
    }
    placed = { tile: mine, left: mine[0], right: mine[1], seat };
    s.board.push(placed);
    if (s.openingTile && tileKey(mine) === "6-6") addBonus(s, seat, "OPENING_DOUBLE_SIX", s.bonuses.openingDoubleSix);
  } else {
    const l = leftEnd(s)!;
    const r = rightEnd(s)!;
    const fitsLeft = hasNumber(mine, l);
    const fitsRight = hasNumber(mine, r);
    if (!fitsLeft && !fitsRight) throw new DominoError("Esa ficha no encaja en ningún extremo");
    let chosen = side;
    if (!chosen) {
      if (fitsLeft && fitsRight && l !== r) throw new DominoError("Indica el lado (left o right)");
      chosen = fitsLeft ? "left" : "right";
    }
    if (chosen === "left" && !fitsLeft) throw new DominoError("No encaja a la izquierda");
    if (chosen === "right" && !fitsRight) throw new DominoError("No encaja a la derecha");

    // Capicúa: la ficha que te deja sin fichas encajaba en ambos extremos (mesa con ≥2 fichas).
    // Cuenta tanto con extremos iguales (3…3 y ficha 3-5) como distintos (3…5 y ficha 3-5).
    const isCapicua = hand.length === 1 && s.board.length >= 2 && fitsLeft && fitsRight;

    if (chosen === "left") {
      // el lado derecho de la ficha debe tocar el extremo izquierdo actual
      const other = mine[1] === l ? mine[0] : mine[1];
      placed = { tile: mine, left: other, right: l, seat };
      s.board.unshift(placed);
      s.leftPlays++;
    } else {
      const other = mine[0] === r ? mine[1] : mine[0];
      placed = { tile: mine, left: r, right: other, seat };
      s.board.push(placed);
    }
    if (isCapicua) addBonus(s, seat, "CAPICUA", s.bonuses.capicua);
  }
  // Paso corrido: vuelve a jugar el mismo jugador porque todos los demás pasaron.
  if (s.lastPlaySeat === seat && s.passesSinceLastPlay === s.numPlayers - 1) {
    addBonus(s, seat, "PASO_CORRIDO", s.bonuses.pasoCorrido);
  }

  hand.splice(idx, 1);
  s.lastPlaySeat = seat;
  s.consecutivePasses = 0;
  s.passesSinceLastPlay = 0;

  if (hand.length === 0) return finishDomino(s, seat);
  s.turn = nextSeat(seat, s.numPlayers);
  return s;
}

function recordPass(s: HandState, seat: number) {
  s.passes.push({ seat, left: leftEnd(s) ?? -1, right: rightEnd(s) ?? -1 });
}

function doDraw(s: HandState, seat: number): HandState {
  if (legalMoves(s, seat).length > 0) throw new DominoError("Tienes jugada: no puedes robar");
  if (!canDraw(s)) throw new DominoError("No hay pozo para robar");
  s.hands[seat].push(s.boneyard.pop()!);
  recordPass(s, seat); // robar = no tenía ninguno de los extremos
  return s;
}

function doPass(s: HandState, seat: number): HandState {
  if (legalMoves(s, seat).length > 0) throw new DominoError("Tienes jugada: no puedes pasar");
  if (canDraw(s)) throw new DominoError("Debes robar del pozo antes de pasar");
  recordPass(s, seat);
  s.consecutivePasses++;
  s.passesSinceLastPlay++;
  if (s.consecutivePasses >= s.numPlayers) return finishBlocked(s);
  s.turn = nextSeat(seat, s.numPlayers);
  return s;
}

// ------------------------------------------------------------------ cierre

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

function pipsBySeat(s: HandState): number[] {
  return s.hands.map((h) => sum(h.map(pips)));
}

function finish(s: HandState, result: Omit<HandResult, "pipsBySeat" | "remainingHands">): HandState {
  s.status = "finished";
  s.result = { ...result, pipsBySeat: pipsBySeat(s), remainingHands: structuredClone(s.hands) };
  return s;
}

/** Se acabó la mano: gana el equipo que sale. Puntos = fichas restantes de los demás jugadores. */
function finishDomino(s: HandState, seat: number): HandState {
  const others = pipsBySeat(s).filter((_, i) => i !== seat);
  return finish(s, { kind: "DOMINO", winnerSeat: seat, winnerTeam: teamOf(seat), points: sum(others) });
}

/** Trancado: gana el equipo con menos puntos en mano. Empate → TIE (se devuelven créditos). */
function finishBlocked(s: HandState): HandState {
  const bySeat = pipsBySeat(s);
  const teamPips = [0, 0];
  bySeat.forEach((p, seat) => (teamPips[teamOf(seat)] += p));
  if (teamPips[0] === teamPips[1]) {
    return finish(s, { kind: "TIE", winnerSeat: null, winnerTeam: null, points: 0 });
  }
  const winnerTeam = teamPips[0] < teamPips[1] ? 0 : 1;
  // el "ganador" individual es el de su equipo con menos puntos (el que sale en la siguiente mano)
  let winnerSeat = -1;
  bySeat.forEach((p, seat) => {
    if (teamOf(seat) === winnerTeam && (winnerSeat < 0 || p < bySeat[winnerSeat])) winnerSeat = seat;
  });
  return finish(s, { kind: "BLOCKED", winnerSeat, winnerTeam, points: sum(bySeat) });
}

/**
 * Un jugador agotó su tiempo de turno: su equipo pierde la mano.
 * El equipo contrario suma las fichas que quedaron en las manos del equipo que perdió.
 */
export function timeoutHand(state: HandState, seat: number): HandState {
  if (state.status !== "playing") throw new DominoError("La mano ya terminó");
  const s = structuredClone(state) as HandState;
  const loserTeam = teamOf(seat);
  const winnerTeam = 1 - loserTeam;
  const bySeat = pipsBySeat(s);
  let winnerSeat = -1;
  let points = 0;
  bySeat.forEach((p, i) => {
    if (teamOf(i) === loserTeam) points += p;
    else if (winnerSeat < 0 || p < bySeat[winnerSeat]) winnerSeat = i; // sale quien tenga menos puntos
  });
  return finish(s, { kind: "TIMEOUT", winnerSeat, winnerTeam, points });
}
