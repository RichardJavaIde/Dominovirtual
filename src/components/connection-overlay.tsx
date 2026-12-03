"use client";

import { useEffect, useState } from "react";
import { Spinner } from "./ui";
import { useSocket } from "./socket-provider";

/**
 * Cartel "Reconectando…" sobre la partida cuando se corta la conexión. Aparece tras 1,5 s (para no parpadear
 * con cortes mínimos), bloquea los toques y desaparece solo al volver. La partida sigue corriendo en el servidor.
 */
export function ConnectionOverlay({ gameRunning = true }: { gameRunning?: boolean }) {
  const { status } = useSocket();
  const down = status !== "connected";
  const [late, setLate] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setLate(down), down ? 1500 : 0);
    return () => clearTimeout(t);
  }, [down]);
  if (!down || !late) return null;
  return (
    <div role="alert" className="absolute inset-0 z-[60] flex flex-col items-center justify-center gap-3 bg-black/75 p-6 text-center">
      <Spinner className="size-8" />
      <p className="text-lg font-semibold">Reconectando…</p>
      <p className="max-w-xs text-sm text-ivory-dim">
        Se cortó tu conexión. Tu partida sigue en la mesa{gameRunning ? " y el tiempo de los turnos sigue corriendo" : ""}. Cuando vuelva el internet, continúas donde estabas.
      </p>
    </div>
  );
}
