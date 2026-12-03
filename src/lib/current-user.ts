import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/** Lo mínimo del usuario que puede viajar al navegador (nada sensible). Los montos van como texto. */
export interface CurrentUser {
  id: string;
  name: string;
  image: string | null;
  role: "USER" | "ADMIN";
  permissions: string[];
  balance: string;
  bonusBalance: string;
}

/**
 * Lee la sesión y el usuario en la BD (saldo actualizado). Devuelve null si no hay sesión.
 * Con cacheComponents: llamarla SIEMPRE dentro de un <Suspense>.
 */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const session = await auth();
  if (!session?.user?.id) return null;
  const u = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, name: true, email: true, image: true, role: true, permissions: true, balance: true, bonusBalance: true },
  });
  if (!u) return null;
  return {
    id: u.id,
    name: u.name ?? u.email.split("@")[0],
    image: u.image,
    role: u.role,
    permissions: u.permissions,
    balance: u.balance.toString(),
    bonusBalance: u.bonusBalance.toString(),
  };
}
