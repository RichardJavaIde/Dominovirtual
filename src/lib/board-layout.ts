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
  /** false = algún doble no cupo cruzado como en la mesa real y se usó el último recurso (con fichas más pequeñas suele caber). */
  perfect: boolean;
}

export const MAX_LONG = 58;
export const MIN_LONG = 26;

/** `unit` = medio largo de ficha en píxeles: una ficha acostada mide 2u × u; una de pie, u × 2u. */
export function layoutBoard(board: readonly PlacedTile[], anchor: number, width: number, unit: number): BoardLayout {
  const pad = unit / 2;
  const rowH = 2 * unit;
  const tiles: LaidTile[] = [];
  let perfect = true;
  if (board.length === 0) return { tiles, minY: 0, maxY: 0, height: 0, unit, perfect: true };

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
   * Un brazo de la serpiente. `down`: true = baja (derecho), false = sube (izquierdo). `flipWhenDir`: sentido de la
   * fila en el que la ficha se dibuja al revés.
   *
   * Reglas de la mesa real:
   *  - Un doble SIEMPRE va cruzado a la dirección de la cadena: de pie en una fila, acostado en una columna.
   *  - Un doble se conecta por sus lados largos: detrás de él la cadena sigue en la misma dirección (no se gira desde su punta).
   *  - Los giros se hacen con fichas normales: la fila termina, la cadena baja (o sube) en una columna de fichas de pie
   *    (con los dobles acostados en medio) y la fila nueva sale colgando del final de la columna.
   * Si un doble llega al borde sin sitio para cruzarse y seguir, se adelanta el giro a una ficha anterior (se repite el
   * cálculo marcando esa ficha en `forced`).
   */
  const arm = (indices: number[], startDir: 1 | -1, startEdge: number, down: boolean, flipWhenDir: 1 | -1) => {
    const forced = new Set<number>();
    for (let attempt = 0; attempt <= indices.length; attempt++) {
      const out: LaidTile[] = [];
      const pass = { perfect: true };
      const stuckAt = runArm(indices, startDir, startEdge, down, flipWhenDir, forced, out, pass);
      if (stuckAt === null) {
        tiles.push(...out);
        if (!pass.perfect) perfect = false;
        return;
      }
      forced.add(stuckAt);
    }
  };

  /** Coloca un brazo. Devuelve null si todo cupo, o el índice de la ficha que debe adelantar el giro. */
  const runArm = (
    indices: number[], startDir: 1 | -1, startEdge: number, down: boolean, flipWhenDir: 1 | -1,
    forced: ReadonlySet<number>, out: LaidTile[], pass: { perfect: boolean },
  ): number | null => {
    const put = (index: number, x: number, y: number, w: number, h: number, flip: boolean, hook: boolean, row: number) =>
      out.push({ index, x, y, w, h, vertical: hook || w < h, flip, hook, row });
    const sign = down ? 1 : -1;
    const limitHi = width - pad;
    const limitLo = pad;

    let mode: "row" | "col" = "row";
    let row = 0;
    let dir: 1 | -1 = startDir;
    let cursor = startEdge;
    let yc = cy(0); // centro de la fila actual
    let colX = 0; // x de las fichas de pie de la columna
    let vy = 0; // extremo abierto de la columna (abajo si baja, arriba si sube)
    let lastColDouble = false;
    // Fichas puestas en la fila actual (para elegir dónde adelantar el giro si hace falta).
    let rowItems: { index: number; dbl: boolean; afterDouble: boolean }[] = [];

    for (let k = 0; k < indices.length; k++) {
      const i = indices[k];
      const dbl = isDouble(board[i]);
      const prevDouble = isDouble(board[k === 0 ? a : indices[k - 1]]);

      if (mode === "col") {
        if (dbl) {
          // Doble en la columna: acostado, cruzado a la bajada, centrado bajo la ficha anterior.
          put(i, colX - unit / 2, down ? vy : vy - unit, 2 * unit, unit, dir === flipWhenDir, false, row);
          vy += sign * unit;
          lastColDouble = true;
          continue;
        }
        if (lastColDouble || forced.has(i)) {
          // Tras un doble (o si hay que alargar la columna) la cadena sigue bajando: ficha de pie.
          put(i, colX, down ? vy : vy - 2 * unit, unit, 2 * unit, false, true, row);
          vy += sign * 2 * unit;
          lastColDouble = false;
          continue;
        }
        // Gira: la fila nueva arranca con una ficha acostada colgando del final de la columna.
        row += sign;
        dir = dir === 1 ? -1 : 1;
        yc = vy + (sign * unit) / 2;
        cursor = dir === 1 ? colX : colX + unit;
        put(i, dir === 1 ? cursor : cursor - 2 * unit, yc - unit / 2, 2 * unit, unit, dir === flipWhenDir, false, row);
        cursor += dir * 2 * unit;
        mode = "row";
        rowItems = [{ index: i, dbl: false, afterDouble: false }];
        continue;
      }

      const room = dir === 1 ? limitHi - cursor : cursor - limitLo;
      const turnHere = () => {
        if (prevDouble) pass.perfect = false; // gancho al costado de un doble: solo cuando no hay otra opción
        // Gancho: de pie, pegado al final de la fila; desde él la cadena baja (o sube) en columna.
        const hx = dir === 1 ? cursor : cursor - unit;
        const hy = down ? yc - unit / 2 : yc + unit / 2 - 2 * unit;
        put(i, hx, hy, unit, 2 * unit, false, true, row);
        colX = hx;
        vy = down ? hy + 2 * unit : hy;
        lastColDouble = false;
        mode = "col";
      };
      /** La última ficha de la fila desde la que se puede girar (normal y sin un doble justo antes). */
      const earlierTurn = () => {
        for (let j = rowItems.length - 1; j >= 0; j--) if (!rowItems[j].dbl && !rowItems[j].afterDouble) return rowItems[j].index;
        return null;
      };

      if (dbl) {
        // De pie en la fila; detrás deben caber una ficha acostada y el gancho.
        if (4 * unit <= room) {
          const x = dir === 1 ? cursor : cursor - unit;
          put(i, x, yc - unit, unit, 2 * unit, false, false, row);
          cursor += dir * unit;
          rowItems.push({ index: i, dbl: true, afterDouble: false });
          continue;
        }
        const back = earlierTurn();
        if (back !== null) return back;
        // Sin un punto de giro limpio (dobles alternados desde el centro): gira la ficha anterior aunque quede al costado
        // de su doble; así este doble va acostado en la columna. Nunca se gira desde la punta de un doble.
        const last = rowItems[rowItems.length - 1];
        if (last && !last.dbl && !forced.has(last.index)) return last.index;
        // Último recurso (prácticamente imposible): el doble cierra la fila y la cadena baja desde él.
        pass.perfect = false;
        const x = dir === 1 ? cursor : cursor - unit;
        put(i, x, yc - unit, unit, 2 * unit, false, false, row);
        colX = x;
        vy = down ? yc + unit : yc - unit;
        lastColDouble = true;
        mode = "col";
        continue;
      }

      if (!forced.has(i) && 3 * unit <= room) {
        // Cabe acostada y deja sitio para un posible gancho.
        put(i, dir === 1 ? cursor : cursor - 2 * unit, yc - unit / 2, 2 * unit, unit, dir === flipWhenDir, false, row);
        cursor += dir * 2 * unit;
        rowItems.push({ index: i, dbl: false, afterDouble: prevDouble });
        continue;
      }
      if (prevDouble && !forced.has(i)) {
        // No se gira justo detrás de un doble (quedarían dos fichas de pie en paralelo): se adelanta el giro.
        const back = earlierTurn();
        if (back !== null) return back;
      }
      turnHere();
    }
    return null;
  };

  // Derecha: el índice crece, baja y, en las filas que van hacia la izquierda, las fichas se dibujan al revés.
  arm(Array.from({ length: board.length - 1 - a }, (_, k) => a + 1 + k), 1, cx + centerW, true, -1);
  // Izquierda: el índice baja, sube y, en las filas que van hacia la derecha, las fichas se dibujan al revés.
  arm(Array.from({ length: a }, (_, k) => a - 1 - k), -1, cx, false, 1);

  const minY = Math.min(...tiles.map((t) => t.y));
  const maxY = Math.max(...tiles.map((t) => t.y + t.h));
  return { tiles, minY, maxY, height: maxY - minY, unit, perfect };
}

/** Elige el tamaño de ficha más grande con el que toda la mesa cabe en `width × height`. */
export function fitBoard(board: readonly PlacedTile[], anchor: number, width: number, height: number): BoardLayout {
  // El tamaño más grande que cabe en alto; si así algún doble no queda cruzado como en la mesa real, se prueba más pequeño.
  let fallback: BoardLayout | null = null;
  for (let long = MAX_LONG; long >= MIN_LONG; long -= 2) {
    const l = layoutBoard(board, anchor, width, long / 2);
    if (l.height > height) continue;
    if (l.perfect) return l;
    fallback ??= l;
  }
  return fallback ?? layoutBoard(board, anchor, width, MIN_LONG / 2);
}
