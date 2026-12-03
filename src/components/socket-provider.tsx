"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { io, type Socket } from "socket.io-client";

export type SocketStatus = "connecting" | "connected" | "disconnected";
interface SocketCtx {
  socket: Socket | null;
  status: SocketStatus;
}
const Ctx = createContext<SocketCtx>({ socket: null, status: "connecting" });

/**
 * Una sola conexión Socket.io para toda la app.
 * El token del servidor caduca en 60 s, por eso `auth` es una FUNCIÓN: Socket.io la ejecuta en cada
 * intento de (re)conexión y así siempre se envía un token nuevo.
 */
export function SocketProvider({ children }: { children: ReactNode }) {
  const [socket] = useState<Socket | null>(() =>
    typeof window === "undefined"
      ? null
      : io({
          autoConnect: false,
          auth: (cb) => {
            fetch("/api/socket-token", { cache: "no-store" })
              .then((r) => (r.ok ? r.json() : Promise.reject(new Error("sin sesión"))))
              .then((d: { token: string }) => cb({ token: d.token }))
              .catch(() => cb({ token: "" }));
          },
        }),
  );
  const [status, setStatus] = useState<SocketStatus>("connecting");

  useEffect(() => {
    if (!socket) return;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const onConnect = () => setStatus("connected");
    const onDisconnect = (reason: string) => {
      setStatus("disconnected");
      // "io server disconnect": el servidor nos echó a propósito y Socket.io NO reintenta solo.
      if (reason === "io server disconnect") retry = setTimeout(() => socket.connect(), 3000);
    };
    const onAttempt = () => setStatus("connecting");
    const onError = () => {
      setStatus("disconnected");
      // Si el servidor rechazó el handshake (token), Socket.io no reintenta solo: lo hacemos nosotros.
      if (!socket.active) retry = setTimeout(() => socket.connect(), 3000);
    };
    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("connect_error", onError);
    socket.io.on("reconnect_attempt", onAttempt);
    socket.connect();
    return () => {
      clearTimeout(retry);
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("connect_error", onError);
      socket.io.off("reconnect_attempt", onAttempt);
      socket.disconnect();
    };
  }, [socket]);

  return <Ctx value={{ socket, status }}>{children}</Ctx>;
}

export const useSocket = () => useContext(Ctx);
