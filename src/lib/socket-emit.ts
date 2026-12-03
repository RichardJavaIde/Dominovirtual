import type { Socket } from "socket.io-client";

export type AckResult = { ok: true; [k: string]: unknown } | { ok: false; error: string };

/** Envía un evento y espera la respuesta del servidor (con tiempo límite, para no quedar colgado sin conexión). */
export function emitAck(socket: Socket | null, event: string, payload?: unknown, timeoutMs = 8000): Promise<AckResult> {
  return new Promise((resolve) => {
    if (!socket || !socket.connected) return resolve({ ok: false, error: "Sin conexión. Intenta de nuevo en un momento" });
    const timer = setTimeout(() => resolve({ ok: false, error: "El servidor tardó en responder. Intenta de nuevo" }), timeoutMs);
    socket.emit(event, payload, (res: AckResult) => {
      clearTimeout(timer);
      resolve(res);
    });
  });
}
