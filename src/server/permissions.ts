/**
 * Permisos de administración configurables. Un admin con todos los permisos "puede todo";
 * otro puede tener solo los que se le asignen (p. ej. atender retiros y nada más).
 */
import { prisma } from "@/lib/prisma";

export const PERMISSIONS = [
  "MANAGE_CREDITS", // ajustar créditos manualmente
  "REVIEW_DEPOSITS", // aprobar/rechazar recargas
  "REVIEW_WITHDRAWALS", // atender retiros
  "MANAGE_CONFIG", // editar SystemConfig
  "MANAGE_BANK_ACCOUNTS", // cuentas de la plataforma
  "VIEW_METRICS", // dashboard
  "MANAGE_ADMINS", // asignar roles y permisos
] as const;
export type PermissionKey = (typeof PERMISSIONS)[number];

export class ForbiddenError extends Error {
  constructor(message = "No tienes permiso para esta acción") {
    super(message);
    this.name = "ForbiddenError";
  }
}

export const hasPermission = (u: { role: string; permissions: readonly string[] }, p: PermissionKey) =>
  u.role === "ADMIN" && u.permissions.includes(p);

/** Comprueba en la BD (nunca en el cliente) que el usuario sigue siendo admin con ese permiso. */
export async function requirePermission(userId: string, p: PermissionKey) {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, permissions: true } });
  if (!u || !hasPermission(u, p)) throw new ForbiddenError();
}

/** Correos de los admins que tienen un permiso (para avisarles de solicitudes nuevas). */
export async function adminEmailsWith(p: PermissionKey): Promise<string[]> {
  const admins = await prisma.user.findMany({
    where: { role: "ADMIN", permissions: { has: p } },
    select: { email: true },
  });
  return admins.map((a) => a.email);
}

/** Para pantallas que sirven a varios permisos: basta con tener uno. Devuelve cuáles tiene. */
export async function requireAnyPermission(userId: string, ps: readonly PermissionKey[]): Promise<PermissionKey[]> {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, permissions: true } });
  const has = u ? ps.filter((p) => hasPermission(u, p)) : [];
  if (has.length === 0) throw new ForbiddenError();
  return has;
}
