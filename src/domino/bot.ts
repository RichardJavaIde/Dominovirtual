/**
 * Bot de La Casa. Solo usa información que un jugador real vería:
 * su propia mano, el tablero, cuántas fichas hay en el pozo y quién pasó en qué números.
 * Nunca mira las fichas del rival ni el contenido del pozo.
 *
 * Modos:
 *  - WIN : heurística fuerte (suelta fichas pesadas y dobles, controla extremos,
 *          aprovecha los números en que el rival pasó y busca trancar a favor).
 *  - LOSE: "deja ganar": juega sin plan (prefiere soltar fichas pequeñas, se queda
 *          con las pesadas, evita trancar). Aun así NO garantiza la derrota: el reparto manda.
 */
import {
  type Action,
  type HandState,
  type Move,
  type Side,
  canDraw,
  countOnBoard,
  legalMoves,
  teamOf,
} from "./game";
import { type Rng, type Tile, defaultRng, hasNumber, isDouble, pips, tileKey } from "./tiles";

export type BotMode = "WIN" | "LOSE";

interface Projection {
  left: number;
  right: number;
  remaining: Tile[];
}

/** Estado simulado tras jugar `move` (solo extremos y mi mano restante). */
function project(state: HandState, seat: number, move: Move): Projection {
  const { tile, side } = move;
  const remaining = state.hands[seat].filter((t) => tileKey(t) !== tileKey(tile));
  if (state.board.length === 0) return { left: tile[0], right: tile[1], remaining };
  const l = state.board[0].left;
  const r = state.board[state.board.length - 1].right;
  if (side === "left") {
    const other = tile[1] === l ? tile[0] : tile[1];
    return { left: other, right: r, remaining };
  }
  const other = tile[0] === r ? tile[1] : tile[0];
  return { left: l, right: other, remaining };
}

/** ¿Quedaría la mesa cerrada (no existen más fichas para ninguno de los dos extremos)? */
function closesBoard(state: HandState, move: Move, p: Projection): boolean {
  const boardAfter = [
    ...state.board,
    { tile: move.tile, left: 0, right: 0, seat: 0 },
  ];
  return countOnBoard(boardAfter, p.left) === 7 && countOnBoard(boardAfter, p.right) === 7;
}

function sidesToNumbers(state: HandState, seat: number, mine: boolean): Set<number> {
  // números en los que alguien (propio equipo o rival) pasó/robó → no los tiene
  const set = new Set<number>();
  for (const pr of state.passes) {
    const sameTeam = teamOf(pr.seat) === teamOf(seat);
    if (sameTeam !== mine) continue;
    if (pr.seat === seat) continue;
    if (pr.left >= 0) set.add(pr.left);
    if (pr.right >= 0) set.add(pr.right);
  }
  return set;
}

function scoreMove(state: HandState, seat: number, move: Move, mode: BotMode, rng: Rng): number {
  const p = project(state, seat, move);
  const t = move.tile;

  if (mode === "LOSE") {
    // Sin plan: tiende a soltar fichas chicas y a no cerrar la mesa.
    let s = -pips(t) + rng() * 6;
    if (closesBoard(state, move, p)) s -= 50;
    return s;
  }

  if (p.remaining.length === 0) return 10_000; // me quedo sin fichas: gano

  let s = pips(t); // soltar fichas pesadas primero
  if (isDouble(t)) s += 3; // los dobles son difíciles de colocar después

  // Quedarme con fichas de los números que dejo expuestos
  for (const end of new Set([p.left, p.right])) {
    const mineWithEnd = p.remaining.filter((x) => hasNumber(x, end)).length;
    s += mineWithEnd * 2.5;
  }

  // Dejar extremos en los que los rivales ya pasaron (les obligo a pasar/robar)
  const oppNoHave = sidesToNumbers(state, seat, false);
  const partnerNoHave = sidesToNumbers(state, seat, true);
  for (const end of new Set([p.left, p.right])) {
    if (oppNoHave.has(end)) s += 6;
    if (partnerNoHave.has(end)) s -= 4;
  }

  // Trancar solo si me conviene (poca cuenta en mano)
  if (closesBoard(state, move, p)) {
    const myPips = p.remaining.reduce((a, x) => a + pips(x), 0);
    s += myPips <= 18 ? 15 : -12;
  }

  return s + rng() * 0.5; // desempate
}

export function chooseBotAction(
  state: HandState,
  seat: number,
  mode: BotMode,
  rng: Rng = defaultRng,
): Action {
  const moves = legalMoves(state, seat);
  if (moves.length === 0) {
    return canDraw(state) ? { type: "draw", seat } : { type: "pass", seat };
  }
  let best = moves[0];
  let bestScore = -Infinity;
  for (const m of moves) {
    const sc = scoreMove(state, seat, m, mode, rng);
    if (sc > bestScore) {
      bestScore = sc;
      best = m;
    }
  }
  const side: Side = best.side;
  return { type: "play", seat, tile: best.tile, side };
}
