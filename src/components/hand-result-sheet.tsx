"use client";

import type { PublicView } from "@/domino/view";
import { relativeSeat } from "@/lib/domino-ui";
import { BONUS_LABELS, HAND_KIND_LABELS, describeHandResult, explainHandResult } from "@/lib/hand-result";
import type { RoomSnapshot } from "@/server/rooms";
import { DominoTile } from "./domino-tile";
import { useCountdown } from "./use-countdown";

const TONE: Record<"win" | "lose" | "draw", string> = { win: "text-gold", lose: "text-ivory", draw: "text-ivory-dim" };

export const seatNames = (room: RoomSnapshot, n: number) => Array.from({ length: n }, (_, seat) => room.players.find((p) => p.seat === seat)?.name ?? "Jugador");

/**
 * Todo lo de una mano terminada: qué pasó, POR QUÉ se ganó o perdió (con números), bonos y las fichas reveladas.
 * Se usa entre manos y también en la pantalla final (la última mano nunca pasa por la ventana de pausa).
 */
export function HandSummaryBlock({ room, view }: { room: RoomSnapshot; view: PublicView }) {
  const r = view.handResult;
  if (!r) return null;
  const n = view.numPlayers;
  const names = seatNames(room, n);
  const me = { seat: view.mySeat, team: view.myTeam };
  const sum = describeHandResult(r, me, names, n);
  const seats = Array.from({ length: n }, (_, seat) => seat).sort((a, b) => relativeSeat(a, view.mySeat, n) - relativeSeat(b, view.mySeat, n));

  return (
    <div className="space-y-3">
      <div className="text-center">
        <p className="text-[11px] font-semibold uppercase tracking-[0.3em] text-ivory-dim">{HAND_KIND_LABELS[r.kind]}</p>
        <h2 className={`mt-1 text-2xl font-extrabold ${TONE[sum.tone]} ${sum.tone === "win" ? "anim-glow" : ""}`}>{sum.title}</h2>
        <p className="mt-1 text-sm text-ivory-dim">{sum.detail}</p>
        <p className="mt-2 rounded-xl bg-felt-950 p-3 text-left text-sm">
          <b>¿Por qué? </b>
          {explainHandResult(r, me, names, n)}
        </p>
      </div>

      {view.bonusEvents.length > 0 && (
        <ul className="space-y-1 rounded-xl bg-felt-950 p-3 text-sm" aria-label="Bonos de la mano">
          {view.bonusEvents.map((b, i) => (
            <li key={i} className="flex items-center justify-between gap-2">
              <span>
                ✨ {BONUS_LABELS[b.type]} <span className="text-ivory-dim">· {names[b.seat]}</span>
              </span>
              <span className="font-semibold text-gold">+{b.points}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="space-y-2">
        <p className="text-xs uppercase tracking-widest text-ivory-dim">Fichas que quedaron</p>
        {seats.map((seat) => {
          const tiles = r.remainingHands[seat] ?? [];
          const winner = r.winnerSeat === seat;
          return (
            <div key={seat} className={`rounded-xl px-3 py-2 ${winner ? "bg-gold/15 ring-1 ring-gold" : "bg-felt-950"}`}>
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium">
                  {seat === view.mySeat ? "Tú" : names[seat]}
                  {winner ? " 🏆" : ""}
                </span>
                <span className="text-ivory-dim">{tiles.length === 0 ? "sin fichas" : `${r.pipsBySeat[seat]} puntos en fichas`}</span>
              </div>
              {tiles.length > 0 && (
                <div className="mt-1 flex flex-wrap gap-1">
                  {tiles.map((t) => (
                    <DominoTile key={`${t[0]}-${t[1]}`} a={t[0]} b={t[1]} orientation="horizontal" long={34} />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Ventana entre manos: resumen de la mano, marcador y cuenta atrás de la siguiente. */
export function HandResultSheet({ room, view }: { room: RoomSnapshot; view: PublicView }) {
  const left = useCountdown(room.nextHandAt, room.serverTime);
  if (!view.handResult) return null;

  const n = view.numPlayers;
  const secs = left === null ? null : Math.ceil(left / 1000);
  const myScore = view.scores[view.myTeam];
  const theirScore = view.scores[view.myTeam === 0 ? 1 : 0];

  return (
    <div className="anim-fade-in absolute inset-0 z-30 flex items-center justify-center bg-black/65 p-3">
      <div className="anim-pop max-h-full w-full space-y-3 overflow-y-auto rounded-2xl border border-gold/60 bg-felt-900 p-4 shadow-2xl">
        <HandSummaryBlock room={room} view={view} />

        <div className="flex items-center justify-between rounded-xl bg-felt-950 px-3 py-2 text-sm">
          <span className="text-ivory-dim">Marcador</span>
          <span className="font-bold tabular-nums">
            {n === 4 ? "Nosotros" : "Tú"} {myScore} – {theirScore} {n === 4 ? "Ellos" : "Rival"}
          </span>
        </div>

        {secs !== null && (
          <p className="text-center text-sm text-ivory-dim">
            Siguiente mano en <b className="text-ivory">{secs}</b>…
          </p>
        )}
      </div>
    </div>
  );
}
