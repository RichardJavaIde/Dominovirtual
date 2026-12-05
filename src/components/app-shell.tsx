"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { formatMoney } from "@/lib/format";
import { initSound } from "@/lib/sound";
import { NotificationBell } from "./notification-bell";
import { useNotifications } from "./notifications-provider";
import { RoomBanner } from "./room-banner";
import { useRoom } from "./room-provider";
import { useSocket } from "./socket-provider";
import { useUser } from "./user-provider";

const NAV = [
  { href: "/play", label: "Jugar", icon: "🎲" },
  { href: "/wallet", label: "Billetera", icon: "💰" },
  { href: "/profile", label: "Perfil", icon: "👤" },
];

/** Cuando llega un aviso en vivo (recarga aprobada, retiro pagado...) se vuelve a leer el servidor: saldo y listas se actualizan solos. */
function LiveRefresh() {
  const { lastLive } = useNotifications();
  const router = useRouter();
  useEffect(() => {
    if (lastLive) router.refresh();
  }, [lastLive, router]);
  return null;
}

/** El saldo cambia al empezar la partida (se aparta la apuesta), al terminar (se paga) y al cerrarse la sala (se devuelve): se relee en cada cambio. */
function RoomBalanceRefresh() {
  const { room, closedReason } = useRoom();
  const router = useRouter();
  const key = `${room?.code ?? ""}:${room?.status ?? ""}:${closedReason ?? ""}`;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    router.refresh();
  }, [key, router]);
  return null;
}

/** Marco de todas las pantallas: cabecera (marca, saldo, campana), aviso de conexión y navegación inferior. */
export function AppShell({ children }: { children: ReactNode }) {
  const user = useUser();
  const { status } = useSocket();
  const pathname = usePathname();
  useEffect(() => initSound(), []); // el primer toque en cualquier pantalla activa el audio (iPhone lo exige); así ya suena cuando empieza la partida
  const nav = user.role === "ADMIN" ? [...NAV, { href: "/admin", label: "Admin", icon: "🛡️" }] : NAV;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col">
      <LiveRefresh />
      <RoomBalanceRefresh />
      <header className="sticky top-0 z-20 border-b border-felt-800 bg-felt-950/95 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="flex items-center justify-between gap-2 px-4 py-2">
          <Link href="/play" className="text-lg font-bold tracking-wide text-gold">
            Dominó
          </Link>
          <div className="flex items-center gap-1">
            <span className="rounded-full bg-felt-800 px-3 py-1 text-sm font-semibold tabular-nums">{formatMoney(user.balance)}</span>
            <NotificationBell />
          </div>
        </div>
        {status !== "connected" && (
          <p role="status" className="bg-gold/15 px-4 py-1 text-center text-xs text-gold">
            {status === "connecting" ? "Conectando…" : "Sin conexión. Reintentando…"}
          </p>
        )}
        <RoomBanner />
      </header>

      <main className="flex-1 px-4 py-4 pb-28">{children}</main>

      <nav
        aria-label="Navegación principal"
        className="fixed inset-x-0 bottom-0 z-20 mx-auto w-full max-w-md border-t border-felt-800 bg-felt-950/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
      >
        <ul className="flex">
          {nav.map((item) => {
            const active = pathname === item.href || pathname.startsWith(item.href + "/");
            return (
              <li key={item.href} className="flex-1">
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs ${active ? "text-gold" : "text-ivory-dim"}`}
                >
                  <span aria-hidden className="text-xl leading-none">
                    {item.icon}
                  </span>
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
