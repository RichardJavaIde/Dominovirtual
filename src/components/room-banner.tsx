"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRoom } from "./room-provider";

/** Aviso fijo bajo la cabecera: te recuerda que tienes una sala (o por qué se cerró), desde cualquier pantalla. */
export function RoomBanner() {
  const { room, closedReason, dismissClosed } = useRoom();
  const pathname = usePathname();
  const onRoom = pathname === "/play/room";

  if (closedReason) {
    return (
      <div role="status" className="flex items-center justify-between gap-2 bg-danger/15 px-4 text-sm text-danger">
        <span className="py-2">Tu sala se cerró: {closedReason}</span>
        <button type="button" aria-label="Cerrar aviso" onClick={dismissClosed} className="flex size-11 shrink-0 items-center justify-center">
          ✕
        </button>
      </div>
    );
  }
  if (!room || onRoom) return null;
  const text = room.status === "WAITING" ? `Tu sala ${room.code} espera jugadores` : room.status === "ACTIVE" ? `Tienes una partida en curso (${room.code})` : "Tu partida terminó";
  return (
    <Link href="/play/room" className="flex min-h-11 items-center justify-between gap-2 bg-gold/20 px-4 text-sm font-medium text-gold">
      <span>{text}</span>
      <span aria-hidden>Volver →</span>
    </Link>
  );
}
