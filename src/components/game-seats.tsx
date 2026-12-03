"use client";

import { useState } from "react";
import type { RoomSnapshot } from "@/server/rooms";
import { DominoTile } from "./domino-tile";
import { useCountdown } from "./use-countdown";

type Player = RoomSnapshot["players"][number];

/** "sin conexión · 25 s": cuánto falta para que pierda la partida si no vuelve. */
function Disconnected({ p, serverTime }: { p: Player; serverTime: number }) {
  const left = useCountdown(p.disconnectDeadline, serverTime, 500);
  return (
    <span className="text-danger">
      {" "}
      · sin conexión{left !== null ? ` ${Math.ceil(left / 1000)} s` : ""}
    </span>
  );
}

/** Fichas boca abajo en fila (rival de enfrente), con el reparto animado. */
function RowTiles({ count, long, baseDelay }: { count: number; long: number; baseDelay: number }) {
  const [initialCount] = useState(count);
  return (
    <div className="mt-1 flex justify-center pl-3">
      {Array.from({ length: Math.min(count, 10) }, (_, i) => (
        <span key={i} className="anim-deal-down -ml-3" style={{ animationDelay: `${i < initialCount ? baseDelay + i * 90 : 0}ms` }}>
          <DominoTile a={0} b={0} faceDown long={long} />
        </span>
      ))}
    </div>
  );
}

/** Fichas boca abajo apiladas en columna (rivales de los lados). */
function ColumnTiles({ count, baseDelay }: { count: number; baseDelay: number }) {
  const [initialCount] = useState(count);
  return (
    <div className="mt-1 flex flex-col items-center pt-2">
      {Array.from({ length: Math.min(count, 10) }, (_, i) => (
        <span key={i} className="anim-deal-down -mt-2.5 block" style={{ animationDelay: `${i < initialCount ? baseDelay + i * 90 : 0}ms` }}>
          <DominoTile a={0} b={0} faceDown orientation="horizontal" long={30} />
        </span>
      ))}
    </div>
  );
}

/** Rival de enfrente (en 1 vs 1, tu rival; en 2 vs 2, tu compañero). */
export function TopSeat({ p, count, turn, long, baseDelay, serverTime, partner }: { p: Player; count: number; turn: boolean; long: number; baseDelay: number; serverTime: number; partner: boolean }) {
  return (
    <div className={`min-w-0 rounded-xl px-2 py-1 text-center ${turn ? "bg-gold/15 ring-1 ring-gold" : ""}`}>
      <p className="truncate text-xs font-medium">
        {p.name}
        {p.isHouse ? " 🏠" : ""}
        {partner ? " (compañero)" : ""}
        {!p.connected && <Disconnected p={p} serverTime={serverTime} />}
      </p>
      <RowTiles count={count} long={long} baseDelay={baseDelay} />
      <p className="mt-0.5 text-[11px] text-ivory-dim">
        {count} ficha{count === 1 ? "" : "s"}
      </p>
    </div>
  );
}

/** Rival de un lado de la mesa (solo 2 vs 2): una columna estrecha pegada al borde. */
export function SideSeat({ p, count, turn, side, baseDelay, serverTime }: { p: Player; count: number; turn: boolean; side: "left" | "right"; baseDelay: number; serverTime: number }) {
  return (
    <div className={`absolute inset-y-0 z-10 flex w-12 flex-col items-center justify-center ${side === "left" ? "left-0" : "right-0"}`}>
      <div className={`flex w-full flex-col items-center rounded-xl py-1 ${turn ? "bg-gold/15 ring-1 ring-gold" : ""}`}>
        <p className="w-full truncate text-center text-[10px] font-medium leading-tight">{p.name}</p>
        {!p.connected && (
          <p className="text-center text-[9px] leading-tight">
            <Disconnected p={p} serverTime={serverTime} />
          </p>
        )}
        <ColumnTiles count={count} baseDelay={baseDelay} />
        <p className="mt-0.5 text-[10px] text-ivory-dim">{count}</p>
      </div>
    </div>
  );
}
