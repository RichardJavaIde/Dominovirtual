import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/current-user";
import type { PermissionKey } from "@/server/permissions";

/**
 * Para páginas de /admin (llamar dentro de un <Suspense>): exige rol ADMIN y, si se indica, un permiso.
 * Se lee de la BD en cada visita, así que quitarle permisos a un admin surte efecto de inmediato.
 */
export async function requireAdmin(permission?: PermissionKey) {
  const user = await getCurrentUser();
  if (user?.role !== "ADMIN") redirect("/play");
  if (permission && !user.permissions.includes(permission)) redirect("/admin");
  return user;
}
