/**
 * Mesa en serpiente "de verdad": la cadena de fichas es continua y cada giro se hace con una ficha de pie
 * (el "gancho") que toca el final de una fila y el comienzo de la siguiente, como en una mesa real.
 *
 * La primera ficha jugada (`anchor`) queda fija en el centro de la fila 0. El brazo derecho avanza hacia la
 * derecha y, al llegar al borde, baja con un gancho y vuelve hacia la izquierda; el brazo izquierdo hace lo
 * mismo hacia arriba. Todo cabe en pantalla, sin desplazarse. Módulo puro: se prueba sin navegador.
 */
import type { PlacedTile } from "@/domino/game";

export interface LaidTile {
  index: number;
  x: number;
  y: number;
  w: number;
  h: number;
  /** De pie: los dobles y los ganchos de las esquinas. */
  vertical: boolean;
  /** true = hay que dibujar la ficha al revés (números intercambiados): esa fila avanza en sentido contrario. */
  flip: boolean;
  /** Ficha de giro entre dos filas (de pie, tocando el final de una y el comienzo de la otra). */
  hook: boolean;
  row: number;
}
export interface BoardLayout {
  tiles: LaidTile[];
  /** Coordenada y más alta y más baja ocupadas (para centrar la mesa en su caja). */
  minY: number;
  maxY: number;
  height: number;
  unit: number;
}

export const MAX_LONG = 58;
export const MIN_LONG = 26;

/** `unit` = medio largo de ficha en píxeles: una ficha acostada mide 2u × u; una de pie, u × 2u. */
export function layoutBoard(board: readonly PlacedTile[], anchor: number, width: number, unit: number): BoardLayout {
  const pad = unit / 2;
  const rowH = 2 * unit;
  const tiles: LaidTile[] = [];
  if (board.length === 0) return { tiles, minY: 0, maxY: 0, height: 0, unit };

  const a = Math.min(Math.max(anchor, 0), board.length - 1);
  const isDouble = (p: PlacedTile) => p.left === p.right;
  /** Eje y del centro de la fila r. */
  const cy = (r: number) => r * rowH + unit;
  const lay = (index: number, x: number, y: number, w: number, h: number, flip: boolean, hook: boolean, row: number) =>
    tiles.push({ index, x, y, w, h, vertical: hook || w < h, flip, hook, row });

  const centerW = isDouble(board[a]) ? unit : 2 * unit;
  const cx = width / 2 - centerW / 2;
  if (isDouble(board[a])) lay(a, cx, cy(0) - unit, unit, 2 * unit, false, false, 0);
  else lay(a, cx, cy(0) - unit / 2, 2 * unit, unit, false, false, 0);

  /**
   * Un brazo. `down`: true = baja (derecho), false = sube (izquierdo). `flipWhenDir`: sentido de la fila en el que
   * la ficha se dibuja al revés. Una ficha entra en la fila si, tras ponerla, aún queda sitio para un gancho.
   */
  const arm = (indices: number[], startDir: 1 | -1, startEdge: number, down: boolean, flipWhenDir: 1 | -1) => {
    let row = 0;
    let dir: 1 | -1 = startDir;
    let cursor = startEdge;
    // Eje y del centro de la fila actual (se corre media ficha si un doble cuelga de un gancho).
    let yc = cy(0);
    let afterHook = false;
    const limitHi = width - pad;
    const limitLo = pad;
    for (const i of indices) {
      const p = board[i];
      const dbl = isDouble(p);
      const room = dir === 1 ? limitHi - cursor : cursor - limitLo;
      if (dbl && afterHook) {
        // Doble justo después de un gancho: va atravesado, colgado del gancho (su centro queda media ficha más allá).
        yc += down ? unit / 2 : -unit / 2;
        const x = dir === 1 ? cursor : cursor - unit;
        lay(i, x, yc - unit, unit, 2 * unit, false, false, row);
        cursor += dir * unit;
        afterHook = false;
        continue;
      }
      // Un doble va atravesado (de pie) si detrás aún caben una ficha acostada y el gancho; si no, el propio doble hace el giro.
      const standing = dbl && 4 * unit <= room;
      const w = standing ? unit : 2 * unit;
      if (w + unit <= room && !(dbl && !standing)) {
        // Cabe en la fila (y deja espacio para un posible gancho).
        const x = dir === 1 ? cursor : cursor - w;
        if (standing) lay(i, x, yc - unit, unit, 2 * unit, false, false, row);
        else lay(i, x, yc - unit / 2, 2 * unit, unit, dir === flipWhenDir, false, row);
        cursor += dir * w;
        afterHook = false;
      } else {
        // Gancho: de pie, pegado al final de la fila; la fila siguiente cuelga de él (o se apoya sobre él, si sube).
        const hx = dir === 1 ? cursor : cursor - unit;
        const hy = down ? yc - unit / 2 : yc + unit / 2 - 2 * unit;
        lay(i, hx, hy, unit, 2 * unit, false, true, row);
        row += down ? 1 : -1;
        yc += down ? rowH : -rowH;
        dir = dir === 1 ? -1 : 1;
        cursor = dir === 1 ? hx : hx + unit;
        afterHook = true;
      }
    }
  };
  // Derecha: el índice crece, baja y, en las filas que van hacia la izquierda, las fichas se dibujan al revés.
  arm(Array.from({ length: board.length - 1 - a }, (_, k) => a + 1 + k), 1, cx + centerW, true, -1);
  // Izquierda: el índice baja, sube y, en las filas que van hacia la derecha, las fichas se dibujan al revés.
  arm(Array.from({ length: a }, (_, k) => a - 1 - k), -1, cx, false, 1);

  const minY = Math.min(...tiles.map((t) => t.y));
  const maxY = Math.max(...tiles.map((t) => t.y + t.h));
  return { tiles, minY, maxY, height: maxY - minY, unit };
}

/** Elige el tamaño de ficha más grande con el que toda la mesa cabe en `width × height`. */
export function fitBoard(board: readonly PlacedTile[], anchor: number, width: number, height: number): BoardLayout {
  let layout = layoutBoard(board, anchor, width, MIN_LONG / 2);
  for (let long = MAX_LONG; long >= MIN_LONG; long -= 2) {
    const l = layoutBoard(board, anchor, width, long / 2);
    layout = l;
    if (l.height <= height) break;
  }
  return layout;
}
