/**
 * Lectura de usuarios para el panel de control. Ven la lista y la ficha quienes tengan MANAGE_ADMINS o
 * MANAGE_CREDITS; cada bloque de la ficha (permisos, ajuste) solo se entrega con su permiso propio.
 * Nunca se devuelven datos bancarios ni documentos: eso solo lo ve quien atiende un retiro.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { type PermissionKey, requireAnyPermission } from "./permissions";
import { PAGE_SIZE, type Page } from "./wallet-history";

export const USER_ROLE_FILTERS = ["all", "admins", "users"] as const;
export type UserRoleFilter = (typeof USER_ROLE_FILTERS)[number];
const VIEW: readonly PermissionKey[] = ["MANAGE_ADMINS", "MANAGE_CREDITS"];

export interface UserListItem {
  id: string;
  name: string | null;
  email: string;
  role: "USER" | "ADMIN";
  balance: string;
  createdAt: string;
}

export async function getUsersPage(adminId: string, opts: { cursor?: string; q?: string; role?: UserRoleFilter } = {}): Promise<Page<UserListItem>> {
  await requireAnyPermission(adminId, VIEW);
  const where: Prisma.UserWhereInput = {};
  if (opts.role === "admins") where.role = "ADMIN";
  if (opts.role === "users") where.role = "USER";
  const q = opts.q?.trim().slice(0, 60);
  if (q) where.OR = [{ name: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }];

  const rows = await prisma.user.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: PAGE_SIZE + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
    select: { id: true, name: true, email: true, role: true, balance: true, createdAt: true },
  });
  const more = rows.length > PAGE_SIZE;
  const slice = more ? rows.slice(0, PAGE_SIZE) : rows;
  return {
    items: slice.map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, balance: u.balance.toString(), createdAt: u.createdAt.toISOString() })),
    nextCursor: more ? slice[slice.length - 1].id : null,
  };
}

export interface UserDetail {
  id: string;
  name: string | null;
  email: string;
  role: "USER" | "ADMIN";
  createdAt: string;
  balance: string;
  bonusBalance: string;
  withdrawable: string;
  pendingDeposits: number;
  pendingWithdrawals: number;
  matchesPlayed: number;
  recent: { id: string; type: string; amount: string; balanceAfter: string; note: string | null; createdAt: string }[];
  /** Qué puede hacer QUIEN MIRA en esta ficha (nunca se confía en esto desde el cliente: cada acción lo vuelve a comprobar). */
  can: { adjust: boolean; access: boolean; isSelf: boolean };
  /** Permisos del usuario visto; solo se entregan a quien gestiona accesos. */
  permissions: string[] | null;
}

export async function getUserDetail(adminId: string, userId: string): Promise<UserDetail | null> {
  const mine = await requireAnyPermission(adminId, VIEW);
  const u = await prisma.user.findUnique({ where: { id: userId } });
  if (!u) return null;
  const [pendingDeposits, pendingWithdrawals, matchesPlayed, recent] = await Promise.all([
    prisma.depositRequest.count({ where: { userId, status: "PENDING" } }),
    prisma.withdrawalRequest.count({ where: { userId, status: "PENDING" } }),
    prisma.matchPlayer.count({ where: { userId } }),
    prisma.transaction.findMany({ where: { userId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 10 }),
  ]);
  const canAccess = mine.includes("MANAGE_ADMINS");
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    createdAt: u.createdAt.toISOString(),
    balance: u.balance.toString(),
    bonusBalance: u.bonusBalance.toString(),
    withdrawable: u.balance.minus(u.bonusBalance).toString(),
    pendingDeposits,
    pendingWithdrawals,
    matchesPlayed,
    recent: recent.map((t) => ({ id: t.id, type: t.type, amount: t.amount.toString(), balanceAfter: t.balanceAfter.toString(), note: t.note, createdAt: t.createdAt.toISOString() })),
    can: { adjust: mine.includes("MANAGE_CREDITS"), access: canAccess, isSelf: adminId === userId },
    permissions: canAccess ? u.permissions : null,
  };
}
