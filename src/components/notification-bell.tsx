"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { timeAgo } from "@/lib/format";
import { useNotifications, type NotificationItem } from "./notifications-provider";

/** Campana con contador y panel desplegable de la bandeja. */
export function NotificationBell() {
  const { items, unread, markRead } = useNotifications();
  const [open, setOpen] = useState(false);
  const router = useRouter();

  function openItem(n: NotificationItem) {
    if (!n.readAt) void markRead([n.id]);
    setOpen(false);
    if (n.link) router.push(n.link);
  }

  return (
    <div className="relative">
      <button
        type="button"
        aria-label={unread ? `Notificaciones: ${unread} sin leer` : "Notificaciones"}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="relative grid size-11 place-items-center rounded-xl text-xl hover:bg-felt-800 active:bg-felt-800"
      >
        <span aria-hidden>🔔</span>
        {unread > 0 && (
          <span className="absolute right-1 top-1 grid min-w-5 place-items-center rounded-full bg-danger px-1 text-[11px] font-bold leading-5 text-felt-950">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <>
          {/* Capa invisible: tocar fuera cierra el panel */}
          <button type="button" aria-label="Cerrar" className="fixed inset-0 z-30 cursor-default" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-12 z-40 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-felt-700 bg-felt-900 shadow-xl">
            <div className="flex items-center justify-between border-b border-felt-700 px-4 py-3">
              <h2 className="font-semibold">Notificaciones</h2>
              {unread > 0 && (
                <button type="button" onClick={() => void markRead()} className="min-h-11 px-1 text-sm text-gold">
                  Marcar todas
                </button>
              )}
            </div>
            <ul className="max-h-[60dvh] overflow-y-auto">
              {items.length === 0 && <li className="px-4 py-8 text-center text-sm text-ivory-dim">No tienes notificaciones</li>}
              {items.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => openItem(n)}
                    className="flex w-full min-h-11 flex-col gap-0.5 border-b border-felt-800 px-4 py-3 text-left hover:bg-felt-800 active:bg-felt-800"
                  >
                    <span className="flex items-center gap-2 text-sm font-semibold">
                      {!n.readAt && <span aria-label="Sin leer" className="size-2 shrink-0 rounded-full bg-gold" />}
                      {n.title}
                    </span>
                    <span className="text-sm text-ivory-dim">{n.body}</span>
                    <span className="text-xs text-ivory-dim/70">{timeAgo(n.createdAt)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </div>
  );
}
