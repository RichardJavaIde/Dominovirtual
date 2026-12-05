"use client";

import { useCallback, useEffect, useState } from "react";
import { type Tile, tileKey } from "@/domino/tiles";
import type { PublicView } from "@/domino/view";
import { formatMoney } from "@/lib/format";
import { TARGET_LABELS } from "@/lib/game-labels";
import { boardEnds, opponentPosition, playableKeys, relativeSeat, sidesOf } from "@/lib/domino-ui";
import { emitAck } from "@/lib/socket-emit";
import type { RoomSnapshot } from "@/server/rooms";
import { DominoTile, type TileState } from "./domino-tile";
import { SideSeat, TopSeat } from "./game-seats";
import { INTRO } from "@/lib/game-intro";
import { ConnectionOverlay } from "./connection-overlay";
import { useGameSounds } from "./use-game-sounds";
import { useCountdown } from "./use-countdown";
import { setMuted, useMuted } from "@/lib/sound";
import { GameTable } from "./game-table";
import { HandResultSheet } from "./hand-result-sheet";
import { useSocket } from "./socket-provider";
import { Button, Card, Spinner } from "./ui";

/** Pantalla completa de la partida. Todo lo que muestra viene de `room.view`, lo único que el servidor deja ver. */
export function GameScreen({ room }: { room: RoomSnapshot }) {
  if (!room.view) return <Spinner className="mx-auto mt-8 block size-8" />;
  return <Board room={room} view={room.view} />;
}

// ------------------------------------------------------------ cuenta atrás del turno

/** Barra que se vacía hasta que vence el turno. Solo se actualiza desde temporizadores (no al renderizar). */
function TurnBar({ deadline, serverTime, mine }: { deadline: number; serverTime: number; mine: boolean }) {
  const [state, setState] = useState<{ left: number; total: number } | null>(null);
  useEffect(() => {
    const received = Date.now(); // se compara con el reloj del servidor, no con el del teléfono
    let total = 0;
    const tick = () => {
      const left = Math.max(0, deadline - (serverTime + (Date.now() - received)));
      total = Math.max(total, left);
      setState({ left, total });
    };
    const first = setTimeout(tick, 0);
    const every = setInterval(tick, 250);
    return () => {
      clearTimeout(first);
      clearInterval(every);
    };
  }, [deadline, serverTime]);
  if (!state || state.total === 0) return null;
  const secs = Math.ceil(state.left / 1000);
  const urgent = mine && secs <= 10;
  return (
    <div className={`flex items-center gap-2 ${mine ? "motion-safe:animate-pulse" : ""}`} aria-label={`Quedan ${secs} segundos`}>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-felt-800">
        <div className={`h-full rounded-full ${urgent ? "bg-danger" : "bg-gold"}`} style={{ width: `${(state.left / state.total) * 100}%` }} />
      </div>
      <span className={`w-8 text-right text-xs tabular-nums ${urgent ? "text-danger" : "text-ivory-dim"}`}>{secs}s</span>
    </div>
  );
}

// ---------------------------------------------------------------------- tablero

function Board({ room, view }: { room: RoomSnapshot; view: PublicView }) {
  const { socket } = useSocket();
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [menu, setMenu] = useState(false);
  // Presentación al empezar la partida (una sola vez por sala en este dispositivo). Mientras dura, el reparto espera.
  const [intro] = useState(() => view.handNumber === 1 && view.board.length === 0 && !introSeen(room.code));
  const [introOn, setIntroOn] = useState(intro);
  const endIntro = useCallback(() => setIntroOn(false), []); // estable: si cambiara en cada render, el temporizador de la presentación se reiniciaría
  const dealBase = view.handNumber === 1 && intro ? INTRO.dealAt : 0;
  useGameSounds(view, dealBase, intro);
  // Mientras dura la presentación (y el margen del servidor) nadie puede lanzar fichas.
  const startsIn = useCountdown(room.startsAt, room.serverTime, 250);
  const locked = introOn || (startsIn !== null && startsIn > 0);

  const n = view.numPlayers;
  const playing = view.handStatus === "playing";
  const ends = boardEnds(view.board);
  const playable = playableKeys(view.moves);

  // El servidor puede avisar de un error (p. ej. jugada rechazada): se muestra unos segundos.
  useEffect(() => {
    if (!socket) return;
    let t: ReturnType<typeof setTimeout>;
    const onMsg = (p: { message: string }) => {
      setNotice(p.message);
      clearTimeout(t);
      t = setTimeout(() => setNotice(""), 4000);
    };
    socket.on("error:msg", onMsg);
    return () => {
      clearTimeout(t);
      socket.off("error:msg", onMsg);
    };
  }, [socket]);

  // La selección solo vale mientras sea mi turno y esa ficha siga siendo jugable (se deriva, no se guarda aparte).
  const selTile = view.isMyTurn && selected ? view.myHand.find((t) => tileKey(t) === selected) : undefined;
  const selSides = selTile ? sidesOf(view.moves, selTile) : [];
  const active = selTile && selSides.length > 0 ? selTile : null;

  async function act(payload: { type: "play"; tile: Tile; side: "left" | "right" } | { type: "draw" } | { type: "pass" }) {
    setBusy(true);
    setNotice("");
    const res = await emitAck(socket, "game:action", payload.type === "play" ? { ...payload, tile: [...payload.tile] } : payload);
    setBusy(false);
    if (!res.ok) return setNotice(res.error);
    setSelected(null);
  }

  function tapTile(t: Tile) {
    if (locked || !view.isMyTurn || !playing) return;
    const key = tileKey(t);
    if (!playable.has(key)) return setNotice("Esa ficha no encaja en ningún extremo");
    setNotice("");
    setSelected((s) => (s === key ? null : key));
  }

  const rivals = room.players.filter((p) => p.seat !== view.mySeat).map((p) => ({ p, pos: opponentPosition(relativeSeat(p.seat, view.mySeat, n), n) }));
  const topRivals = rivals.filter((r) => r.pos === "top").map((r) => r.p);
  const sideRivals = rivals.flatMap((r) => (r.pos === "left" || r.pos === "right" ? [{ p: r.p, side: r.pos }] : []));
  const nameOf = (seat: number) => room.players.find((p) => p.seat === seat)?.name ?? "Rival";
  const hand = [...view.myHand].sort((a, b) => tileKey(a).localeCompare(tileKey(b)));
  const myScore = view.scores[view.myTeam];
  const theirScore = view.scores[view.myTeam === 0 ? 1 : 0];
  const myWins = view.handWins[view.myTeam];
  const theirWins = view.handWins[view.myTeam === 0 ? 1 : 0];
  const sideLabel = (s: "left" | "right") => (s === "left" ? `◀ Izquierda (${ends?.left})` : `Derecha (${ends?.right}) ▶`);

  return (
    <div className="fixed inset-0 z-40 bg-felt-950">
      <div className="mx-auto flex h-full w-full max-w-md flex-col pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]">
      {/* barra superior */}
      <div className="flex items-center justify-between gap-2 border-b border-felt-800 px-2">
        <button type="button" aria-label="Menú" onClick={() => setMenu(true)} className="flex size-11 items-center justify-center text-xl text-ivory-dim">
          ☰
        </button>
        <div className="text-center">
          <p className="text-sm font-semibold tabular-nums">
            {n === 4 ? "Nosotros" : "Tú"} {myScore} <span className="text-ivory-dim">–</span> {theirScore} {n === 4 ? "Ellos" : "Rival"}
          </p>
          <p className="text-[11px] text-ivory-dim">
            Mano {view.handNumber} · {TARGET_LABELS[room.target]}
            {room.target === "BEST_OF_3" ? ` (${myWins}–${theirWins})` : ""}
          </p>
        </div>
        <div className="w-24 text-right text-xs">
          <p className="text-ivory-dim">Pozo</p>
          <p className="font-semibold tabular-nums text-gold">{formatMoney(room.pot)}</p>
        </div>
      </div>

      {/* rival de enfrente (en 1 vs 1, tu rival; en 2 vs 2, tu compañero) */}
      <div className="flex justify-center gap-3 px-2 py-2">
        {topRivals.map((p) => (
          <TopSeat
            key={`${p.seat}-${view.handNumber}`}
            p={p}
            count={view.tileCounts[p.seat] ?? 0}
            turn={playing && view.turn === p.seat}
            long={n === 4 ? 30 : 40}
            baseDelay={dealBase}
            serverTime={room.serverTime}
            partner={n === 4}
          />
        ))}
      </div>

      {/* mesa (en 2 vs 2, los rivales de los lados quedan pegados a sus bordes) */}
      <div className="relative min-h-0 flex-1 bg-felt-900">
        {sideRivals.map(({ p, side }) => (
          <SideSeat
            key={`${p.seat}-${view.handNumber}`}
            p={p}
            side={side}
            count={view.tileCounts[p.seat] ?? 0}
            turn={playing && view.turn === p.seat}
            baseDelay={dealBase}
            serverTime={room.serverTime}
          />
        ))}
        {ends && (
          <>
            <span className={`pointer-events-none absolute top-2 z-10 rounded-full bg-felt-950/80 px-3 py-1 text-sm font-bold text-gold ${n === 4 ? "left-14" : "left-2"}`}>◀ {ends.left}</span>
            <span className={`pointer-events-none absolute top-2 z-10 rounded-full bg-felt-950/80 px-3 py-1 text-sm font-bold text-gold ${n === 4 ? "right-14" : "right-2"}`}>{ends.right} ▶</span>
          </>
        )}
        <GameTable board={view.board} anchor={view.anchor} sideInset={n === 4 ? 48 : 0} />
        {view.rule === "DRAW" && (
          <span className="pointer-events-none absolute bottom-2 right-2 rounded-full bg-felt-950/80 px-3 py-1 text-xs text-ivory-dim">Pozo: {view.boneyardCount}</span>
        )}
      </div>

      {/* acciones */}
      <div className="space-y-2 px-3 pb-1 pt-2">
        {playing && room.turnDeadline && <TurnBar deadline={room.turnDeadline} serverTime={room.serverTime} mine={view.isMyTurn} />}
        {notice && (
          <p role="alert" className="text-center text-sm text-danger">
            {notice}
          </p>
        )}
        <div className="flex min-h-12 items-center justify-center gap-2">
          {!playing ? (
            <p className="text-sm text-ivory-dim">Mano terminada. Preparando la siguiente…</p>
          ) : active ? (
            <>
              {ends === null || selSides.length === 1 ? (
                <Button className="flex-1" disabled={busy} onClick={() => void act({ type: "play", tile: active, side: selSides[0] })}>
                  {ends === null ? "Jugar esta ficha" : `Jugar por ${selSides[0] === "left" ? "la izquierda" : "la derecha"} (${selSides[0] === "left" ? ends.left : ends.right})`}
                </Button>
              ) : (
                selSides.map((s) => (
                  <Button key={s} className="flex-1" disabled={busy} onClick={() => void act({ type: "play", tile: active, side: s })}>
                    {sideLabel(s)}
                  </Button>
                ))
              )}
              <Button variant="ghost" disabled={busy} onClick={() => setSelected(null)}>
                Cancelar
              </Button>
            </>
          ) : view.isMyTurn && view.canDraw ? (
            <Button full disabled={busy} onClick={() => void act({ type: "draw" })}>
              No tienes jugada: robar del pozo ({view.boneyardCount})
            </Button>
          ) : view.isMyTurn && view.mustPass ? (
            <Button full disabled={busy} onClick={() => void act({ type: "pass" })}>
              No tienes jugada: pasar
            </Button>
          ) : view.isMyTurn ? (
            <p className="text-sm font-medium text-gold">Tu turno: toca una ficha dorada</p>
          ) : (
            <p className="text-sm text-ivory-dim">Turno de {nameOf(view.turn)}…</p>
          )}
        </div>
      </div>

      {/* mi mano */}
      <div className="border-t border-felt-800 bg-felt-950 px-2 pb-3 pt-4">
        <MyHand
          key={view.handNumber}
          hand={hand}
          baseDelay={dealBase}
          stateOf={(key) => (locked || !view.isMyTurn || !playing ? "normal" : key === selected && active ? "selected" : playable.has(key) ? "playable" : "dim")}
          onTap={tapTile}
        />
      </div>
      </div>
      {menu && <GameMenu room={room} onClose={() => setMenu(false)} />}
      <ConnectionOverlay />
      {view.status === "between_hands" && view.handResult && <HandResultSheet room={room} view={view} />}
      {introOn && <StartIntro room={room} view={view} onDone={endIntro} />}
      {!introOn && startsIn !== null && startsIn > 0 && (
        <div role="status" className="anim-fade-in absolute inset-x-0 top-1/3 z-40 text-center">
          <p className="mx-auto w-fit rounded-full bg-felt-950/90 px-5 py-2 text-lg font-bold text-gold">La partida empieza en {Math.ceil(startsIn / 1000)}…</p>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------------ menú

function GameMenu({ room, onClose }: { room: RoomSnapshot; onClose: () => void }) {
  const { socket } = useSocket();
  const muted = useMuted();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function abandon() {
    setBusy(true);
    const res = await emitAck(socket, "room:leave");
    setBusy(false);
    if (!res.ok) setError(res.error);
    else onClose();
  }
  return (
    <div className="absolute inset-0 z-50 flex items-end bg-black/60 p-3 sm:items-center" onClick={onClose}>
      <Card className="w-full space-y-3" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Partida {room.code}</h2>
          <button type="button" aria-label="Cerrar menú" onClick={onClose} className="flex size-11 items-center justify-center text-ivory-dim">
            ✕
          </button>
        </div>
        <p className="text-sm text-ivory-dim">
          Apuesta {formatMoney(room.bet)} · Pozo {formatMoney(room.pot)}
        </p>
        <Button full variant="secondary" onClick={() => setMuted(!muted)}>
          {muted ? "🔇 Sonido apagado (tocar para activar)" : "🔊 Sonido activado (tocar para silenciar)"}
        </Button>
        {!confirm ? (
          <Button full variant="ghost" onClick={() => setConfirm(true)}>
            Abandonar partida
          </Button>
        ) : (
          <div className="space-y-3 rounded-xl border border-danger p-3">
            <p className="text-sm text-danger">Abandonar cuenta como derrota: perderías tu apuesta de {formatMoney(room.bet)}.</p>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="ghost" disabled={busy} onClick={() => setConfirm(false)}>
                Seguir jugando
              </Button>
              <Button variant="danger" disabled={busy} onClick={() => void abandon()}>
                {busy ? "…" : "Abandonar"}
              </Button>
            </div>
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </Card>
    </div>
  );
}

// ------------------------------------------------------------- reparto animado

/** Mis fichas: al empezar la mano llegan una a una desde el centro; las que robo después entran sin esperar. */
function MyHand({ hand, baseDelay, stateOf, onTap }: { hand: Tile[]; baseDelay: number; stateOf: (key: string) => TileState; onTap: (t: Tile) => void }) {
  const [initial] = useState(() => new Map(hand.map((t, i) => [tileKey(t), i])));
  return (
    <div className="flex flex-wrap items-end justify-center gap-1.5">
      {hand.map((t) => {
        const key = tileKey(t);
        const state = stateOf(key);
        const order = initial.get(key);
        return (
          <button
            key={key}
            type="button"
            onClick={() => onTap(t)}
            aria-label={`Ficha ${t[0]}-${t[1]}`}
            aria-pressed={state === "selected"}
            className="anim-deal-up p-0.5"
            style={{ animationDelay: `${order === undefined ? 0 : baseDelay + order * 90}ms` }}
          >
            <DominoTile a={t[0]} b={t[1]} orientation="vertical" long={hand.length > 8 ? 56 : 68} state={state} />
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- presentación

const introKey = (code: string) => `domino:intro:${code}`;
const introSeen = (code: string) => {
  try {
    return sessionStorage.getItem(introKey(code)) === "1";
  } catch {
    return false;
  }
};

/** "Jugador A  VS  Jugador B", el pozo y un "¡A jugar!" al estilo de una mesa de casino. */
function StartIntro({ room, view, onDone }: { room: RoomSnapshot; view: PublicView; onDone: () => void }) {
  const [leaving, setLeaving] = useState(false);
  const [count, setCount] = useState<number | null>(null); // 3, 2, 1, 0 = "¡A jugar!"
  useEffect(() => {
    try {
      sessionStorage.setItem(introKey(room.code), "1");
    } catch {
      /* sin almacenamiento: la presentación podría repetirse al recargar, no pasa nada */
    }
    const out = setTimeout(() => setLeaving(true), INTRO.totalMs - 400);
    const end = setTimeout(onDone, INTRO.totalMs);
    // cuenta atrás 3 · 2 · 1 y "¡A jugar!" (se actualiza solo desde temporizadores)
    const steps = [...INTRO.countAt.map((ms, i) => setTimeout(() => setCount(3 - i), ms)), setTimeout(() => setCount(0), INTRO.goAt)];
    return () => {
      clearTimeout(out);
      clearTimeout(end);
      steps.forEach(clearTimeout);
    };
  }, [room.code, onDone]);

  const mine = room.players.filter((p) => p.team === view.myTeam).map((p) => (p.seat === view.mySeat ? "Tú" : p.name));
  const theirs = room.players.filter((p) => p.team !== view.myTeam).map((p) => p.name);
  const side = (names: string[]) => (
    <p className="text-balance text-center text-2xl font-extrabold uppercase tracking-wide">{names.join(" y ")}</p>
  );

  return (
    <div
      role="presentation"
      className={`absolute inset-0 z-50 flex flex-col items-center justify-center gap-6 overflow-hidden bg-felt-950/95 px-6 ${leaving ? "anim-fade-out" : "anim-fade-in"}`}
    >
      <div className="anim-spotlight pointer-events-none absolute left-1/2 top-1/2 size-[130vmax] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(212,175,55,0.35)_0%,transparent_55%)]" />
      <p className="anim-fade-in relative text-xs font-semibold uppercase tracking-[0.4em] text-gold" style={{ animationDelay: "150ms" }}>
        {room.mode === "PVE" ? "Contra La Casa" : "Mesa " + room.code}
      </p>
      <div className="relative flex w-full flex-col items-center gap-3">
        <div className="anim-slide-left w-full text-ivory" style={{ animationDelay: "300ms" }}>
          {side(mine)}
        </div>
        <span className="anim-pop text-5xl font-black text-gold [text-shadow:0_0_24px_rgba(212,175,55,0.9)]" style={{ animationDelay: `${INTRO.vsAt}ms` }}>
          VS
        </span>
        <div className="anim-slide-right w-full text-ivory" style={{ animationDelay: "600ms" }}>
          {side(theirs)}
        </div>
      </div>
      <div className="anim-pop relative text-center" style={{ animationDelay: `${INTRO.potAt}ms` }}>
        <p className="text-xs uppercase tracking-widest text-ivory-dim">Pozo</p>
        <p className="text-4xl font-black tabular-nums text-gold [text-shadow:0_0_18px_rgba(212,175,55,0.7)]">{formatMoney(room.pot)}</p>
      </div>
      <div className="relative h-24 text-center" aria-live="polite">
        {count !== null && (
          <p key={count} className={`anim-pop font-black uppercase text-gold [text-shadow:0_0_24px_rgba(212,175,55,0.9)] ${count === 0 ? "text-4xl tracking-widest text-ivory" : "text-7xl"}`}>
            {count === 0 ? "¡A jugar!" : count}
          </p>
        )}
      </div>
    </div>
  );
}
