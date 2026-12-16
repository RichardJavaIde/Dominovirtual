import { describe, expect, it } from "vitest";
import type { PlacedTile } from "@/domino/game";
import { type LaidTile, fitBoard, layoutBoard } from "./board-layout";

/** Mesa de prueba encadenada de verdad: cada ficha empalma con la anterior; cada 5.ª es doble. */
function chain(n: number): PlacedTile[] {
  const out: PlacedTile[] = [];
  let edge = 3;
  for (let i = 0; i < n; i++) {
    const next = i % 5 === 4 ? edge : (edge + 1 + (i % 5)) % 7;
    out.push({ tile: [edge, next], left: edge, right: next, seat: i % 2 });
    edge = next;
  }
  return out;
}
const E = 0.001;
type R = { x: number; y: number; w: number; h: number };
const overlap = (a: R, b: R) => a.x < b.x + b.w - E && b.x < a.x + a.w - E && a.y < b.y + b.h - E && b.y < a.y + a.h - E;
/** Se tocan por un lado: comparten un borde y sus extensiones se solapan en algo más que un punto. */
const touching = (a: R, b: R) => {
  const sx = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const sy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  const sideBySide = (Math.abs(a.x + a.w - b.x) < E || Math.abs(b.x + b.w - a.x) < E) && sy > E;
  const stacked = (Math.abs(a.y + a.h - b.y) < E || Math.abs(b.y + b.h - a.y) < E) && sx > E;
  return sideBySide || stacked;
};

describe("layoutBoard", () => {
  const W = 390;
  const u = 22;

  it("mesa vacía: sin fichas", () => expect(layoutBoard([], 0, W, u).tiles).toEqual([]));

  it("la primera ficha jugada queda centrada en la fila 0", () => {
    const l = layoutBoard(chain(9), 4, W, u);
    const t = l.tiles.find((x) => x.index === 4)!;
    expect(t.row).toBe(0);
    expect(t.x + t.w / 2).toBeCloseTo(W / 2);
  });

  for (const n of [1, 2, 7, 13, 20, 28]) {
    for (const anchor of [0, Math.floor(n / 2), n - 1]) {
      for (const width of [320, 390, 430]) {
        it(`${n} fichas, centro en ${anchor}, ancho ${width}: sin superposiciones, dentro del ancho y TODAS encadenadas`, () => {
          const l = layoutBoard(chain(n), anchor, width, u);
          expect(l.tiles).toHaveLength(n);
          expect(new Set(l.tiles.map((t) => t.index)).size).toBe(n);
          for (const t of l.tiles) {
            expect(t.x).toBeGreaterThanOrEqual(-E);
            expect(t.x + t.w).toBeLessThanOrEqual(width + E);
          }
          for (let i = 0; i < l.tiles.length; i++) for (let j = i + 1; j < l.tiles.length; j++) expect(overlap(l.tiles[i], l.tiles[j])).toBe(false);
          // la cadena es continua: cada ficha toca a la anterior (también en las esquinas, gracias a los ganchos)
          const byIndex = new Map<number, LaidTile>(l.tiles.map((t) => [t.index, t]));
          for (let i = 0; i < n - 1; i++) expect(touching(byIndex.get(i)!, byIndex.get(i + 1)!)).toBe(true);
        });
      }
    }
  }

  it("al llegar al borde se gira con una ficha de pie que une dos filas", () => {
    const l = layoutBoard(chain(28), 14, W, u);
    const hooks = l.tiles.filter((t) => t.hook);
    expect(hooks.length).toBeGreaterThan(0);
    for (const h of hooks) {
      expect(h.vertical).toBe(true);
      expect(h.h).toBe(2 * u);
      expect(h.w).toBe(u);
    }
    // hay filas hacia abajo y hacia arriba del centro
    expect(Math.max(...l.tiles.map((t) => t.row))).toBeGreaterThan(0);
    expect(Math.min(...l.tiles.map((t) => t.row))).toBeLessThan(0);
  });

  it("en la fila central nada va al revés; las filas que invierten el sentido dibujan la ficha al revés", () => {
    const l = layoutBoard(chain(28), 14, W, u);
    for (const t of l.tiles.filter((x) => x.row === 0)) expect(t.flip).toBe(false);
    const rowsDown = l.tiles.filter((t) => t.row === 1 && !t.hook && !t.vertical);
    expect(rowsDown.length).toBeGreaterThan(0);
    expect(rowsDown.every((t) => t.flip)).toBe(true); // derecha, fila 1: avanza hacia la izquierda
    const rowsUp = l.tiles.filter((t) => t.row === -1 && !t.hook && !t.vertical);
    expect(rowsUp.length).toBeGreaterThan(0);
    expect(rowsUp.every((t) => t.flip)).toBe(true); // izquierda, fila −1: avanza hacia la derecha
  });

  it("los dobles van de pie dentro de su fila", () => {
    const l = layoutBoard(chain(10), 0, W, u);
    for (const t of l.tiles.filter((x) => !x.hook)) expect(t.vertical).toBe(t.w < t.h);
  });

  it("la altura medida coincide con lo ocupado", () => {
    const l = layoutBoard(chain(20), 10, W, u);
    expect(l.height).toBeCloseTo(l.maxY - l.minY);
    expect(Math.min(...l.tiles.map((t) => t.y))).toBeCloseTo(l.minY);
  });
});

describe("fitBoard", () => {
  it("con poco espacio achica las fichas hasta que la mesa cabe", () => {
    const board = chain(28);
    const roomy = fitBoard(board, 14, 390, 700);
    const tight = fitBoard(board, 14, 390, 240);
    expect(tight.unit).toBeLessThan(roomy.unit);
    expect(tight.height).toBeLessThanOrEqual(240);
  });
  it("con una sola ficha usa el tamaño máximo", () => {
    expect(fitBoard(chain(1), 0, 390, 300).unit).toBe(29);
  });
});

describe("dobles siempre cruzados a la dirección de la cadena (como en la mesa real)", () => {
  const isDbl = (b: PlacedTile[], i: number) => b[i].left === b[i].right;
  /** Contacto por el lado largo del doble: de pie → vecino al costado; acostado → vecino arriba o abajo. */
  const viaLongSide = (d: LaidTile, n: LaidTile) => {
    const sy = Math.min(d.y + d.h, n.y + n.h) - Math.max(d.y, n.y);
    const sx = Math.min(d.x + d.w, n.x + n.w) - Math.max(d.x, n.x);
    if (d.vertical) return (Math.abs(d.x + d.w - n.x) < E || Math.abs(n.x + n.w - d.x) < E) && sy > E;
    return (Math.abs(d.y + d.h - n.y) < E || Math.abs(n.y + n.h - d.y) < E) && sx > E;
  };
  const tables = function* () {
    for (let n = 6; n <= 28; n++) for (const width of [320, 360, 390, 430]) for (const anchor of [0, Math.floor(n / 2), n - 1]) {
      const b = chain(n);
      yield { b, anchor, l: layoutBoard(b, anchor, width, 22) };
    }
  };

  it("un doble nunca hace de gancho y se une a la ficha anterior y a la siguiente por sus lados largos", () => {
    for (const { b, l } of tables()) {
      const byIndex = new Map(l.tiles.map((t) => [t.index, t]));
      for (const t of l.tiles) {
        if (!isDbl(b, t.index)) continue;
        expect(t.hook).toBe(false);
        for (const j of [t.index - 1, t.index + 1]) {
          const n = byIndex.get(j);
          if (n) expect(viaLongSide(t, n)).toBe(true);
        }
      }
    }
  });

  it("en las columnas de giro los dobles van acostados (y el caso aparece en alguna mesa)", () => {
    let seen = 0;
    for (const { b, l } of tables()) {
      for (const t of l.tiles) if (isDbl(b, t.index) && !t.vertical) seen++;
    }
    expect(seen).toBeGreaterThan(0);
  });
});

describe("giros realistas", () => {
  it("un gancho nunca queda pegado al costado de un doble de pie", () => {
    for (const n of [14, 20, 28]) for (const width of [320, 390, 430]) for (const anchor of [0, Math.floor(n / 2), n - 1]) {
      const l = layoutBoard(chain(n), anchor, width, 22);
      for (const h of l.tiles.filter((t) => t.hook)) {
        const standing = l.tiles.filter((t) => !t.hook && t.vertical && t.row === h.row);
        for (const d of standing) {
          const sideBySide = Math.abs(d.x + d.w - h.x) < 0.001 || Math.abs(h.x + h.w - d.x) < 0.001;
          expect(sideBySide).toBe(false);
        }
      }
    }
  });
});

describe("mesas aleatorias (dobles en cualquier posición)", () => {
  /** Cadena válida al azar: tras una ficha normal puede venir el doble de su extremo (nunca dos dobles seguidos). */
  function randomChain(n: number, seed: number): PlacedTile[] {
    let s = seed;
    const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
    const out: PlacedTile[] = [];
    let edge = Math.floor(rnd() * 7);
    let prevDouble = false;
    for (let i = 0; i < n; i++) {
      const double: boolean = !prevDouble && rnd() < 0.35;
      const next = double ? edge : (edge + 1 + Math.floor(rnd() * 6)) % 7;
      out.push({ tile: [edge, next], left: edge, right: next, seat: i % 2 });
      prevDouble = double;
      edge = next;
    }
    return out;
  }

  it("sin superposiciones, dentro del ancho, encadenadas y con los dobles cruzados", () => {
    let imperfect = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const n = 4 + (seed % 25);
      const b = randomChain(n, seed);
      for (const width of [320, 390]) {
        const anchor = seed % n;
        const l = fitBoard(b, anchor, width, 10_000);
        expect(l.tiles).toHaveLength(n);
        if (!l.perfect) imperfect++;
        for (const t of l.tiles) {
          expect(t.x).toBeGreaterThanOrEqual(-E);
          expect(t.x + t.w).toBeLessThanOrEqual(width + E);
          if (b[t.index].left === b[t.index].right) expect(t.hook).toBe(false);
        }
        for (let i = 0; i < l.tiles.length; i++) for (let j = i + 1; j < l.tiles.length; j++) expect(overlap(l.tiles[i], l.tiles[j])).toBe(false);
        const byIndex = new Map<number, LaidTile>(l.tiles.map((t) => [t.index, t]));
        for (let i = 0; i < n - 1; i++) expect(touching(byIndex.get(i)!, byIndex.get(i + 1)!)).toBe(true);
        // cada doble se une a sus vecinos por los lados largos (de pie → al costado; acostado → arriba/abajo)
        for (const d of l.tiles) {
          if (b[d.index].left !== b[d.index].right) continue;
          for (const nb of [byIndex.get(d.index - 1), byIndex.get(d.index + 1)]) {
            if (!nb) continue;
            const sy = Math.min(d.y + d.h, nb.y + nb.h) - Math.max(d.y, nb.y);
            const sx = Math.min(d.x + d.w, nb.x + nb.w) - Math.max(d.x, nb.x);
            const ok = d.vertical
              ? (Math.abs(d.x + d.w - nb.x) < E || Math.abs(nb.x + nb.w - d.x) < E) && sy > E
              : (Math.abs(d.y + d.h - nb.y) < E || Math.abs(nb.y + nb.h - d.y) < E) && sx > E;
            expect(ok).toBe(true);
          }
        }
      }
    }
    // giro al costado de un doble solo como excepción (dobles alternados desde el centro)
    expect(imperfect).toBeLessThan(600 * 0.03);
  });
});
