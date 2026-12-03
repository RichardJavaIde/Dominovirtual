import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { NotificationsProvider } from "@/components/notifications-provider";
import { RoomProvider } from "@/components/room-provider";
import { SocketProvider } from "@/components/socket-provider";
import { Spinner } from "@/components/ui";
import { UserProvider } from "@/components/user-provider";
import { getCurrentUser } from "@/lib/current-user";

/**
 * Todo lo que está en (app) exige sesión. Con cacheComponents, leer la sesión es "dinámico":
 * por eso va dentro de un componente async envuelto en <Suspense>, no directamente en el layout.
 */
async function Authed({ children }: { children: ReactNode }) {
  await connection();
  const user = await getCurrentUser();
  if (!user) redirect("/");
  return (
    <UserProvider user={user}>
      <SocketProvider>
        <NotificationsProvider>
          <RoomProvider>
            <AppShell>{children}</AppShell>
          </RoomProvider>
        </NotificationsProvider>
      </SocketProvider>
    </UserProvider>
  );
}

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="grid min-h-dvh place-items-center">
          <Spinner className="size-8" />
        </div>
      }
    >
      <Authed>{children}</Authed>
    </Suspense>
  );
}
