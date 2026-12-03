/** Lógica pura del tablero en pantalla (sin React): fácil de probar con tests unitarios. */
import type { Move, PlacedTile, Side } from "@/domino/game";
import { type Tile, tileKey } from "@/domino/tiles";

/** Posiciones de los puntos en una cara (rejilla 3×3: columna 0-2, fila 0-2). */
const TL: [number, number] = [0, 0], TR: [number, number] = [2, 0], ML: [number, number] = [0, 1], C: [number, number] = [1, 1];
const MR: [number, number] = [2, 1], BL: [number, number] = [0, 2], BR: [number, number] = [2, 2];
export const PIP_LAYOUT: Record<number, [number, number][]> = {
  0: [],
  1: [C],
  2: [TL, BR],
  3: [TL, C, BR],
  4: [TL, TR, BL, BR],
  5: [TL, TR, C, BL, BR],
  6: [TL, TR, ML, MR, BL, BR],
};

/** Los dos extremos abiertos de la mesa (null si está vacía). */
export function boardEnds(board: readonly PlacedTile[]): { left: number; right: number } | null {
  if (board.length === 0) return null;
  return { left: board[0].left, right: board[board.length - 1].right };
}

/** Lados por los que se puede jugar una ficha, según las jugadas legales que manda el servidor. */
export function sidesOf(moves: readonly Move[], tile: Tile): Side[] {
  const key = tileKey(tile);
  const sides = moves.filter((m) => tileKey(m.tile) === key).map((m) => m.side);
  return (["left", "right"] as Side[]).filter((s) => sides.includes(s));
}

/** Las fichas de la mano que se pueden jugar ahora mismo. */
export const playableKeys = (moves: readonly Move[]) => new Set(moves.map((m) => tileKey(m.tile)));

/** Posición de un asiento visto desde el mío: 0 = yo, y luego en el orden del turno. */
export const relativeSeat = (seat: number, mySeat: number, n: number) => (seat - mySeat + n) % n;

/** Qué rival es: en 1 vs 1 el de enfrente; en 2 vs 2, el de mi izquierda, mi compañero (enfrente) o el de mi derecha. */
export function opponentPosition(rel: number, n: number): "top" | "left" | "right" | null {
  if (rel === 0) return null;
  if (n === 2) return "top";
  return rel === 1 ? "left" : rel === 2 ? "top" : "right";
}
