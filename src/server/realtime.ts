/**
 * Puente para emitir eventos Socket.io desde cualquier módulo del servidor (wallet, notify...).
 * Se guarda en globalThis porque Next puede cargar este archivo en un bundle distinto al de server.ts:
 * así todos comparten la MISMA instancia de `io`.
 */
import type { Server } from "socket.io";

const g = globalThis as unknown as { __dominoIo?: Server };

export const setIo = (io: Server) => void (g.__dominoIo = io);

export const userRoom = (userId: string) => `user:${userId}`;

/** Emite a todos los sockets abiertos de un usuario. Sin servidor de sockets (tests, scripts) no hace nada. */
export function emitToUser(userId: string, event: string, payload: unknown) {
  g.__dominoIo?.to(userRoom(userId)).emit(event, payload);
}
