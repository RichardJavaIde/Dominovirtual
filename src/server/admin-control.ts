/**
 * Lecturas del panel de control para admins: configuración, métricas y auditoría.
 * CADA función comprueba el permiso en la BD. Los cambios de configuración viven en wallet.ts (updateSystemConfig).
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { AUDIT_TYPES, type AuditRange, type AuditType } from "@/lib/audit-labels";
import { rangeStart } from "@/lib/date-range";
import { getConfig } from "./ledger";
import { requirePermission } from "./permissions";
import { PAGE_SIZE, type Page } from "./wallet-history";

// ================================================================ configuración

/** Campos editables en pantalla (todos los de SystemConfig menos id y updatedAt), siempre como texto. */
export const CONFIG_FIELDS = [
  "houseRtpPercent", "pvpFeePercent", "disconnectTimeoutSec", "turnTimeoutSec",
  "houseMinBet", "houseMaxBet", "pvpMinBet", "welcomeBonus",
  "minDeposit", "maxDeposit", "maxPendingDeposits",
  "minWithdrawal", "maxWithdrawalPerRequest", "maxWithdrawalPerDay", "withdrawRequiresDeposit",
] as const;
export type ConfigField = (typeof CONFIG_FIELDS)[number];
export type ConfigView = Record<Exclude<ConfigField, "withdrawRequiresDeposit">, string> & { withdrawRequiresDeposit: boolean };

export async function getConfigForAdmin(adminId: string): Promise<ConfigView> {
  await requirePermission(adminId, "MANAGE_CONFIG");
  const c = await getConfig();
  const out: Record<string, string | boolean> = {};
  for (const k of CONFIG_FIELDS) out[k] = typeof c[k] === "boolean" ? c[k] : String(c[k]);
  return out as ConfigView;
}

// ================================================================== métricas

export interface Metrics {
  users: { total: number; newWeek: number };
  /** Créditos que hoy tienen los usuarios en su saldo (lo que la plataforma "debe"). */
  circulating: string;
  deposits: { approvedTotal: string; approvedToday: string; pending: number };
  withdrawals: { paidTotal: string; paidToday: string; pending: number; pendingAmount: string };
  matches: { finished: number; today: number };
  house: { pveProfit: string; pvpFees: string; total: string };
}

const startOfToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};
const dec = (v: Prisma.Decimal | null | undefined) => v ?? new Prisma.Decimal(0);

export async function getMetrics(adminId: string): Promise<Metrics> {
  await requirePermission(adminId, "VIEW_METRICS");
  const today = startOfToday();
  const week = new Date(Date.now() - 7 * 86_400_000);

  const [
    usersTotal, usersWeek, balances,
    depAll, depToday, depPending,
    wdAll, wdToday, wdPending,
    finished, finishedToday, pveWon, pveLost, fees,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { createdAt: { gte: week } } }),
    prisma.user.aggregate({ _sum: { balance: true } }),
    prisma.depositRequest.aggregate({ where: { status: "APPROVED" }, _sum: { creditsApproved: true } }),
    prisma.depositRequest.aggregate({ where: { status: "APPROVED", reviewedAt: { gte: today } }, _sum: { creditsApproved: true } }),
    prisma.depositRequest.count({ where: { status: "PENDING" } }),
    prisma.withdrawalRequest.aggregate({ where: { status: "PAID" }, _sum: { amount: true } }),
    prisma.withdrawalRequest.aggregate({ where: { status: "PAID", reviewedAt: { gte: today } }, _sum: { amount: true } }),
    prisma.withdrawalRequest.aggregate({ where: { status: "PENDING" }, _sum: { amount: true }, _count: true }),
    prisma.match.count({ where: { status: "FINISHED" } }),
    prisma.match.count({ where: { status: "FINISHED", finishedAt: { gte: today } } }),
    // Contra La Casa: si ella gana, se queda con la apuesta del jugador; si pierde, paga una igual.
    prisma.match.aggregate({ where: { status: "FINISHED", mode: "PVE", houseWon: true }, _sum: { betAmount: true } }),
    prisma.match.aggregate({ where: { status: "FINISHED", mode: "PVE", houseWon: false }, _sum: { betAmount: true } }),
    prisma.match.aggregate({ where: { status: "FINISHED", mode: "PVP" }, _sum: { feeAmount: true } }),
  ]);

  const pve = dec(pveWon._sum.betAmount).minus(dec(pveLost._sum.betAmount));
  const pvp = dec(fees._sum.feeAmount);
  return {
    users: { total: usersTotal, newWeek: usersWeek },
    circulating: dec(balances._sum.balance).toString(),
    deposits: { approvedTotal: dec(depAll._sum.creditsApproved).toString(), approvedToday: dec(depToday._sum.creditsApproved).toString(), pending: depPending },
    withdrawals: {
      paidTotal: dec(wdAll._sum.amount).toString(), paidToday: dec(wdToday._sum.amount).toString(),
      pending: wdPending._count, pendingAmount: dec(wdPending._sum.amount).toString(),
    },
    matches: { finished, today: finishedToday },
    house: { pveProfit: pve.toString(), pvpFees: pvp.toString(), total: pve.plus(pvp).toString() },
  };
}

// ================================================================= auditoría

export interface AuditItem {
  id: string;
  createdAt: string;
  action: string;
  entity: string;
  entityId: string | null;
  actor: string;
  /** A quién afectó (usuario ajustado, dueño de la solicitud...), si aplica. */
  target: string | null;
  /** Detalle ya convertido a líneas legibles: "campo: valor". */
  details: string[];
}

export interface AuditFilters {
  q?: string;
  type?: AuditType;
  range?: AuditRange;
}

/** Aplana el JSON guardado ({before, after}, {reason}...) en líneas cortas. */
function describe(data: unknown): string[] {
  if (!data || typeof data !== "object") return [];
  const d = data as Record<string, unknown>;
  if (d.before && d.after && typeof d.before === "object" && typeof d.after === "object") {
    const b = d.before as Record<string, unknown>;
    return Object.keys(d.after as object).map((k) => `${k}: ${String(b[k])} → ${String((d.after as Record<string, unknown>)[k])}`);
  }
  return Object.entries(d).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") || "—" : String(v)}`);
}

export async function getAuditPage(adminId: string, cursor?: string, filters: AuditFilters = {}): Promise<Page<AuditItem>> {
  await requirePermission(adminId, "MANAGE_ADMINS");
  const where: Prisma.AuditLogWhereInput = {};

  const actions = AUDIT_TYPES[filters.type ?? "all"]?.actions ?? [];
  if (actions.length) where.action = { in: [...actions] };
  const from = rangeStart(filters.range);
  if (from) where.createdAt = { gte: from };

  // Búsqueda: por nombre/correo de quien lo hizo o del afectado, o por el código de la solicitud.
  const q = filters.q?.trim().slice(0, 60);
  if (q) {
    const people = await prisma.user.findMany({
      where: { OR: [{ name: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }] },
      select: { id: true },
      take: 100,
    });
    const ids = people.map((p) => p.id);
    // Solicitudes de esas personas (para encontrar "lo que le pasó a Fulano" aunque lo haya hecho otro admin)
    const [deps, wds] = ids.length
      ? await Promise.all([
          prisma.depositRequest.findMany({ where: { userId: { in: ids } }, select: { id: true }, take: 300 }),
          prisma.withdrawalRequest.findMany({ where: { userId: { in: ids } }, select: { id: true }, take: 300 }),
        ])
      : [[], []];
    where.OR = [
      { actorId: { in: ids } },
      { entityId: { in: [...ids, ...deps.map((d) => d.id), ...wds.map((w) => w.id)] } },
      { entityId: { startsWith: q } },
    ];
  }

  const rows = await prisma.auditLog.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: PAGE_SIZE + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  });
  const more = rows.length > PAGE_SIZE;
  const slice = more ? rows.slice(0, PAGE_SIZE) : rows;

  // Nombres: de quien actuó y de la persona afectada (según el tipo de entidad).
  const idsOf = (entity: string) => slice.filter((r) => r.entity === entity && r.entityId).map((r) => r.entityId!);
  const [deps, wds] = await Promise.all([
    idsOf("DepositRequest").length ? prisma.depositRequest.findMany({ where: { id: { in: idsOf("DepositRequest") } }, select: { id: true, userId: true } }) : [],
    idsOf("WithdrawalRequest").length ? prisma.withdrawalRequest.findMany({ where: { id: { in: idsOf("WithdrawalRequest") } }, select: { id: true, userId: true } }) : [],
  ]);
  const ownerOf = new Map<string, string>([...deps, ...wds].map((r) => [r.id, r.userId]));
  const userIds = [...new Set([...slice.map((r) => r.actorId), ...idsOf("User"), ...ownerOf.values()])];
  const users = userIds.length ? await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true, email: true } }) : [];
  const names = new Map(users.map((u) => [u.id, u.name ?? u.email]));

  return {
    items: slice.map<AuditItem>((r) => {
      const targetId = r.entity === "User" ? r.entityId : r.entityId ? ownerOf.get(r.entityId) : null;
      return {
        id: r.id,
        createdAt: r.createdAt.toISOString(),
        action: r.action,
        entity: r.entity,
        entityId: r.entityId,
        actor: r.actorId === "system" ? "Sistema" : (names.get(r.actorId) ?? "Usuario eliminado"),
        target: targetId ? (names.get(targetId) ?? "Usuario eliminado") : null,
        details: describe(r.data),
      };
    }),
    nextCursor: more ? slice[slice.length - 1].id : null,
  };
}
