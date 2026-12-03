"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { PlacedTile } from "@/domino/game";
import { tileKey } from "@/domino/tiles";
import { fitBoard } from "@/lib/board-layout";
import { DominoTile } from "./domino-tile";

/**
 * La mesa en serpiente: mide el espacio disponible y elige el tamaño de ficha más grande con el que todo cabe,
 * así que no hay que desplazarse. Cada ficha nueva cae sobre la mesa con una animación.
 */
export function GameTable({ board, anchor, sideInset = 0 }: { board: PlacedTile[]; anchor: number; sideInset?: number }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.floor(e.contentRect.width), h: Math.floor(e.contentRect.height) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const layout = useMemo(() => (size.w > 0 ? fitBoard(board, anchor, size.w, size.h) : null), [board, anchor, size]);

  return (
    <div ref={boxRef} className="absolute inset-y-0 overflow-y-auto overflow-x-hidden" style={{ left: sideInset, right: sideInset }}>
      {board.length === 0 && <p className="absolute inset-0 grid place-items-center text-sm text-ivory-dim">La mesa está vacía</p>}
      {layout && layout.tiles.length > 0 && (
        <div className="relative mx-auto" style={{ width: size.w, height: Math.max(size.h, layout.height) }}>
          {layout.tiles.map((t) => {
            const p = board[t.index];
            const top = t.y - layout.minY + Math.max(0, (size.h - layout.height) / 2);
            return (
              <div
                key={tileKey(p.tile)}
                className="anim-tile-drop absolute transition-[left,top] duration-300 ease-out"
                style={{ left: t.x, top, width: t.w, height: t.h }}
              >
                <DominoTile a={t.flip ? p.right : p.left} b={t.flip ? p.left : p.right} orientation={t.vertical ? "vertical" : "horizontal"} long={2 * layout.unit} />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
