"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { emitAck } from "@/lib/socket-emit";
import type { RoomSnapshot } from "@/server/rooms";
import { useSocket } from "./socket-provider";

interface RoomCtx {
  /** Mi sala actual (null si no estoy en ninguna). */
  room: RoomSnapshot | null;
  /** false hasta saber si estoy en una sala (evita mostrar "no tienes sala" por un instante). */
  loaded: boolean;
  /** Motivo por el que se cerró mi sala (la cancelaron, expiró...), hasta que se descarte. */
  closedReason: string | null;
  dismissClosed: () => void;
  /** Olvida una sala terminada (al volver al lobby). */
  clearRoom: () => void;
}
const Ctx = createContext<RoomCtx>({ room: null, loaded: false, closedReason: null, dismissClosed: () => {}, clearRoom: () => {} });

/** Mantiene en un solo lugar el estado de mi sala: llega en vivo por `room:state` y se recupera al (re)conectar con `room:sync`. */
export function RoomProvider({ children }: { children: ReactNode }) {
  const { socket } = useSocket();
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [closedReason, setClosedReason] = useState<string | null>(null);

  useEffect(() => {
    if (!socket) return;
    const onState = (s: RoomSnapshot) => {
      setRoom(s);
      setClosedReason(null);
      setLoaded(true);
    };
    const onClosed = (p: { reason: string }) => {
      setRoom(null);
      setClosedReason(p.reason);
    };
    const sync = () => {
      void emitAck(socket, "room:sync").then((r) => {
        if (!r.ok) return;
        // Si no hay sala en el servidor pero aquí quedó una terminada (se muestra su resultado), se conserva.
        setRoom((prev) => (r.room ? (r.room as RoomSnapshot) : prev?.status === "FINISHED" ? prev : null));
        setLoaded(true);
      });
    };
    socket.on("room:state", onState);
    socket.on("room:closed", onClosed);
    socket.on("connect", sync);
    if (socket.connected) sync();
    return () => {
      socket.off("room:state", onState);
      socket.off("room:closed", onClosed);
      socket.off("connect", sync);
    };
  }, [socket]);

  const dismissClosed = useCallback(() => setClosedReason(null), []);
  const clearRoom = useCallback(() => setRoom((r) => (r?.status === "FINISHED" ? null : r)), []);

  return <Ctx value={{ room, loaded, closedReason, dismissClosed, clearRoom }}>{children}</Ctx>;
}

export const useRoom = () => useContext(Ctx);
