"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { CurrentUser } from "@/lib/current-user";

const UserContext = createContext<CurrentUser | null>(null);

/** El layout lee el usuario UNA vez en el servidor y lo comparte con todos los componentes de cliente. */
export function UserProvider({ user, children }: { user: CurrentUser; children: ReactNode }) {
  return <UserContext value={user}>{children}</UserContext>;
}

export function useUser(): CurrentUser {
  const u = useContext(UserContext);
  if (!u) throw new Error("useUser debe usarse dentro de <UserProvider>");
  return u;
}
