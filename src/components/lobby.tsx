"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { formatMoney } from "@/lib/format";
import { FORMAT_LABELS, RULE_LABELS, TARGET_LABELS } from "@/lib/game-labels";
import { emitAck } from "@/lib/socket-emit";
import type { OpenRoom } from "@/server/rooms";
import { FilterChips } from "./filters";
import { useSocket } from "./socket-provider";
import { Badge, Button, Card, Input, Spinner } from "./ui";
import { useUser } from "./user-provider";

type FormatFilter = "all" | "ONE_V_ONE" | "TWO_V_TWO";
const FORMAT_OPTIONS: { value: FormatFilter; label: string }[] = [
  { value: "all", label: "Todas" },
  { value: "ONE_V_ONE", label: "1 vs 1" },
  { value: "TWO_V_TWO", label: "2 vs 2" },
];

/** Entrar a una sala: al lograrlo se pasa a la pantalla de la sala. Si ya estás en otra, se dice claro. */
function useJoin() {
  const { socket } = useSocket();
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function join(code: string) {
    setBusy(true);
    setError("");
    const res = await emitAck(socket, "room:join", { code });
    setBusy(false);
    if (!res.ok) return setError(res.error);
    router.push(`/play/room?code=${encodeURIComponent(String(res.code))}`);
  }
  return { join, error, busy };
}

export function Lobby() {
  const { socket, status } = useSocket();
  const { balance } = useUser();
  const { join, error, busy } = useJoin();
  const [rooms, setRooms] = useState<OpenRoom[] | null>(null);
  const [format, setFormat] = useState<FormatFilter>("all");
  const [code, setCode] = useState("");

  // Suscripción al lobby: lista inicial + avisos en vivo. Se repite en cada (re)conexión.
  useEffect(() => {
    if (!socket) return;
    const onRooms = (list: OpenRoom[]) => setRooms(list);
    const watch = () => {
      void emitAck(socket, "lobby:watch").then((r) => r.ok && setRooms(r.rooms as OpenRoom[]));
    };
    socket.on("lobby:rooms", onRooms);
    socket.on("connect", watch);
    if (socket.connected) watch();
    return () => {
      socket.off("lobby:rooms", onRooms);
      socket.off("connect", watch);
      if (socket.connected) socket.emit("lobby:unwatch");
    };
  }, [socket]);

  const visible = (rooms ?? []).filter((r) => format === "all" || r.format === format);

  function submitCode(e: FormEvent) {
    e.preventDefault();
    if (code.trim().length >= 3) void join(code.trim().toUpperCase());
  }

  return (
    <div className="space-y-4">
      <Link href="/play/new" className="flex min-h-14 items-center justify-center rounded-2xl bg-gold px-5 text-lg font-bold text-felt-950 active:bg-gold-dark">
        Crear partida
      </Link>

      <Card>
        <form onSubmit={submitCode} className="flex items-end gap-2">
          <div className="flex-1">
            <Input id="code" label="¿Tienes un código?" placeholder="DOM-1234" autoCapitalize="characters" maxLength={12} value={code} onChange={(e) => setCode(e.target.value)} />
          </div>
          <Button type="submit" variant="secondary" disabled={busy || code.trim().length < 3}>
            Entrar
          </Button>
        </form>
      </Card>

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}{" "}
          {error.startsWith("Ya estás") && (
            <Link href="/play/room" className="underline">
              Ir a mi sala
            </Link>
          )}
        </p>
      )}

      <section className="space-y-3">
        <h2 className="font-semibold">Salas abiertas</h2>
        <FilterChips label="Formato" options={FORMAT_OPTIONS} value={format} onChange={setFormat} />
        {rooms === null && (status === "connected" ? <Spinner className="mx-auto my-4 block" /> : <p className="py-4 text-center text-sm text-ivory-dim">Conectando con el servidor…</p>)}
        {rooms !== null && visible.length === 0 && (
          <p className="py-6 text-center text-sm text-ivory-dim">{rooms.length === 0 ? "No hay salas abiertas. ¡Crea la primera!" : "No hay salas con ese formato"}</p>
        )}
        {visible.map((r) => {
          const short = Number(balance) < Number(r.bet);
          return (
            <Card key={r.code} className="space-y-2 !p-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">{r.creator}</p>
                  <p className="text-xs text-ivory-dim">
                    {FORMAT_LABELS[r.format]} · {RULE_LABELS[r.rule]} · {TARGET_LABELS[r.target]}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-bold tabular-nums text-gold">{formatMoney(r.bet)}</p>
                  <Badge>
                    {r.taken}/{r.capacity} jugadores
                  </Badge>
                </div>
              </div>
              <Button full variant={short ? "secondary" : "primary"} disabled={busy || short} onClick={() => void join(r.code)}>
                {short ? "Saldo insuficiente" : "Unirme"}
              </Button>
            </Card>
          );
        })}
      </section>
    </div>
  );
}
