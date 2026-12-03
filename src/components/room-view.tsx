"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { formatMoney } from "@/lib/format";
import { FORMAT_LABELS, RULE_LABELS, TARGET_LABELS } from "@/lib/game-labels";
import { emitAck } from "@/lib/socket-emit";
import type { RoomSnapshot } from "@/server/rooms";
import { CopyButton } from "./copy-button";
import { FinishScreen } from "./finish-screen";
import { GameScreen } from "./game-screen";
import { useRoom } from "./room-provider";
import { useSocket } from "./socket-provider";
import { Badge, Button, Card, Spinner } from "./ui";

type Player = RoomSnapshot["players"][number];

export function RoomView() {
  const { room, loaded, closedReason, dismissClosed } = useRoom();
  if (!loaded) return <Spinner className="mx-auto mt-8 block size-8" />;
  if (!room) {
    return (
      <Card className="space-y-3">
        <h1 className="text-xl font-bold">No estás en ninguna sala</h1>
        {!closedReason && <p className="text-sm text-ivory-dim">Quizá la partida ya terminó o la sala se cerró. Puedes crear otra o unirte desde el lobby.</p>}
        {closedReason && <p className="text-sm text-danger">Tu sala se cerró: {closedReason}</p>}
        <Link
          href="/play"
          onClick={dismissClosed}
          className="flex min-h-11 items-center justify-center rounded-xl bg-gold px-5 font-semibold text-felt-950 active:bg-gold-dark"
        >
          Ir al lobby
        </Link>
      </Card>
    );
  }
  if (room.status === "WAITING") return <WaitingRoom room={room} />;
  if (room.status === "ACTIVE") return <GameScreen room={room} />;
  return <FinishScreen room={room} />;
}

// ------------------------------------------------------------------ en espera

/** Cuenta atrás hasta que caduca la sala. Solo se actualiza desde temporizadores (no al renderizar). */
function Countdown({ expiresAt, serverTime }: { expiresAt: number; serverTime: number }) {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    const received = Date.now(); // se compara con el reloj del servidor, no con el del teléfono
    const tick = () => setLeft(Math.max(0, expiresAt - (serverTime + (Date.now() - received))));
    const first = setTimeout(tick, 0);
    const every = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(every);
    };
  }, [expiresAt, serverTime]);
  if (left === null) return null;
  const s = Math.ceil(left / 1000);
  return (
    <p className="text-center text-xs text-ivory-dim">
      Si no se llena, la sala se cierra en {Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}
    </p>
  );
}

function Seat({ p, room, canMove, onMove, busy }: { p: Player | undefined; room: RoomSnapshot; canMove: boolean; onMove: (seat: number, team: 0 | 1) => void; busy: boolean }) {
  if (!p) {
    return (
      <div className="flex min-h-14 items-center rounded-xl border border-dashed border-felt-700 px-3 text-sm text-ivory-dim">
        <span className="mr-2 inline-block size-2 animate-pulse rounded-full bg-gold" aria-hidden />
        Esperando jugador…
      </div>
    );
  }
  const other = p.team === 0 ? 1 : 0;
  return (
    <div className="flex min-h-14 items-center justify-between gap-2 rounded-xl bg-felt-950 px-3">
      <div className="min-w-0">
        <p className="truncate font-medium">
          {p.name}
          {p.seat === room.mySeat && <span className="text-ivory-dim"> (tú)</span>}
        </p>
        <p className="text-xs text-ivory-dim">
          {p.isCreator ? "Creador · " : ""}
          {p.connected ? "Conectado" : "Sin conexión"}
        </p>
      </div>
      {canMove && (
        <button
          type="button"
          disabled={busy}
          onClick={() => onMove(p.seat, other as 0 | 1)}
          className="min-h-11 shrink-0 rounded-lg px-3 text-sm text-gold disabled:opacity-50"
        >
          Pasar al equipo {other === 0 ? "A" : "B"}
        </button>
      )}
    </div>
  );
}

function WaitingRoom({ room }: { room: RoomSnapshot }) {
  const { socket } = useSocket();
  const { clearRoom, dismissClosed } = useRoom();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmLeave, setConfirmLeave] = useState(false);

  const me = room.players.find((p) => p.seat === room.mySeat);
  const iAmCreator = !!me?.isCreator;
  const two = room.capacity === 4;
  const missing = room.capacity - room.players.length;

  async function leave() {
    setBusy(true);
    const res = await emitAck(socket, "room:leave");
    setBusy(false);
    if (!res.ok) return setError(res.error);
    clearRoom();
    dismissClosed(); // el aviso de "sala cerrada" lo provoca mi propia salida: no hace falta mostrarlo
    router.push("/play");
  }
  async function move(seat: number, team: 0 | 1) {
    setBusy(true);
    setError("");
    const res = await emitAck(socket, "room:move", { seat, team });
    setBusy(false);
    if (!res.ok) setError(res.error);
  }
  function shareWhatsApp() {
    const text = `Te invito a jugar dominó. Entra con el código ${room.code} (apuesta ${formatMoney(room.bet)}): ${window.location.origin}/play`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
  }

  const teamSlots = (team: number) => {
    const inTeam = room.players.filter((p) => p.team === team);
    return Array.from({ length: room.capacity / 2 }, (_, i) => inTeam[i]);
  };

  return (
    <div className="space-y-4">
      <Card className="space-y-3 text-center">
        <p className="text-sm text-ivory-dim">Código de la sala</p>
        <p className="font-mono text-4xl font-bold tracking-wider text-gold">{room.code}</p>
        <div className="flex justify-center gap-2">
          <CopyButton text={room.code} label="Copiar código" />
          <button type="button" onClick={shareWhatsApp} className="min-h-11 rounded-lg px-3 text-sm text-gold hover:bg-felt-800">
            Compartir por WhatsApp
          </button>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <Badge>{FORMAT_LABELS[room.format]}</Badge>
          <Badge>{RULE_LABELS[room.rule]}</Badge>
          <Badge>{TARGET_LABELS[room.target]}</Badge>
          <Badge tone="warn">Apuesta {formatMoney(room.bet)}</Badge>
          {room.isPrivate && <Badge tone="neutral">Privada</Badge>}
        </div>
      </Card>

      <Card className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Jugadores</h2>
          <span className="text-sm text-ivory-dim">
            {room.players.length}/{room.capacity}
          </span>
        </div>
        {two ? (
          [0, 1].map((team) => (
            <div key={team} className="space-y-2">
              <p className="text-sm font-medium text-ivory-dim">Equipo {team === 0 ? "A" : "B"}</p>
              {teamSlots(team).map((p, i) => (
                <Seat key={p?.seat ?? `e${team}${i}`} p={p} room={room} canMove={iAmCreator && room.players.filter((x) => x.team !== team).length < 2} onMove={move} busy={busy} />
              ))}
            </div>
          ))
        ) : (
          Array.from({ length: room.capacity }, (_, i) => <Seat key={i} p={room.players[i]} room={room} canMove={false} onMove={move} busy={busy} />)
        )}
        <p className="text-center text-sm">
          {missing > 0 ? `Faltan ${missing} jugador${missing === 1 ? "" : "es"}. La partida empieza sola al llenarse.` : "Sala completa: empezando…"}
        </p>
        {iAmCreator && two && <p className="text-center text-xs text-ivory-dim">Como creador puedes pasar jugadores de un equipo al otro.</p>}
        {room.expiresAt && <Countdown expiresAt={room.expiresAt} serverTime={room.serverTime} />}
      </Card>

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {!confirmLeave ? (
        <Button full variant="ghost" onClick={() => setConfirmLeave(true)}>
          {iAmCreator ? "Cancelar sala" : "Salir de la sala"}
        </Button>
      ) : (
        <Card className="space-y-3 border-danger">
          <p className="text-sm">{iAmCreator ? "Se cancelará la sala para todos los jugadores. No se descuenta nada de tu saldo." : "Saldrás de la sala. No se descuenta nada de tu saldo."}</p>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="ghost" disabled={busy} onClick={() => setConfirmLeave(false)}>
              Quedarme
            </Button>
            <Button variant="danger" disabled={busy} onClick={() => void leave()}>
              {busy ? "Saliendo…" : iAmCreator ? "Cancelar sala" : "Salir"}
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}

