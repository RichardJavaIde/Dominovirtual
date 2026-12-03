"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useSocket } from "./socket-provider";

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}
interface NotifCtx {
  items: NotificationItem[];
  unread: number;
  /** Último aviso llegado EN VIVO por el socket (no cuenta la carga inicial): sirve para refrescar pantallas. */
  lastLive: NotificationItem | null;
  /** Marca como leídas las indicadas o, sin ids, todas. */
  markRead: (ids?: string[]) => Promise<void>;
}
const Ctx = createContext<NotifCtx>({ items: [], unread: 0, lastLive: null, markRead: async () => {} });

/** Bandeja en el cliente: carga inicial por API + avisos en vivo con el evento `notification:new`. */
export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { socket, status } = useSocket();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [lastLive, setLastLive] = useState<NotificationItem | null>(null);

  // Cada vez que (re)conecta se vuelve a cargar: así no se pierde nada de lo ocurrido sin conexión.
  useEffect(() => {
    if (status !== "connected") return;
    let alive = true;
    fetch("/api/notifications", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { items: NotificationItem[]; unread: number } | null) => {
        if (alive && d) {
          setItems(d.items);
          setUnread(d.unread);
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [status]);

  useEffect(() => {
    if (!socket) return;
    const onNew = (n: Omit<NotificationItem, "readAt">) => {
      setItems((prev) => (prev.some((p) => p.id === n.id) ? prev : [{ ...n, readAt: null }, ...prev].slice(0, 50)));
      setUnread((u) => u + 1);
      setLastLive({ ...n, readAt: null });
    };
    socket.on("notification:new", onNew);
    return () => void socket.off("notification:new", onNew);
  }, [socket]);

  const markRead = useCallback(async (ids?: string[]) => {
    const now = new Date().toISOString();
    // Optimista: se ve al instante; si el servidor falla, la próxima carga lo corrige.
    setItems((prev) => prev.map((n) => (!n.readAt && (!ids || ids.includes(n.id)) ? { ...n, readAt: now } : n)));
    setUnread((u) => (ids ? Math.max(0, u - ids.length) : 0));
    await fetch("/api/notifications/read", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(ids ? { ids } : {}),
    }).catch(() => {});
  }, []);

  return <Ctx value={{ items, unread, lastLive, markRead }}>{children}</Ctx>;
}

export const useNotifications = () => useContext(Ctx);
