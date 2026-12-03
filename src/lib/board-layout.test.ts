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
