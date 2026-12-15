/**
 * Lecturas del panel de control para admins: configuración, métricas y auditoría.
 * CADA función comprueba el permiso en la BD. Los cambios de configuración viven en wallet.ts (updateSystemConfig).
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { AUDIT_TYPES, type AuditRange, type AuditType } from "@/lib/audit-labels";
import { dayKeyOf, rangeStart } from "@/lib/date-range";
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

/** Un día (hora de RD) con actividad dentro del periodo consultado. */
export interface DayRow {
  day: string;
  matches: number;
  deposits: string;
  withdrawals: string;
  newUsers: number;
  /** Ganancia de la casa ese día (vs La Casa + comisiones PvP). */
  house: string;
}

export interface Metrics {
  /** Fotos del momento: no dependen del periodo. */
  now: { users: number; circulating: string; depositsPending: number; withdrawalsPending: number; withdrawalsPendingAmount: string };
  /** Actividad dentro del periodo (todo el tiempo si no se indica). */
  period: {
    newUsers: number;
    matches: { finished: number; pve: number; pvp: number };
    deposits: { approved: string; count: number };
    withdrawals: { paid: string; count: number };
    house: { pveProfit: string; pvpFees: string; total: string };
  };
  /** Desglose por día (más reciente primero); vacío si no se pidió un periodo. */
  days: DayRow[];
}

const dec = (v: Prisma.Decimal | null | undefined) => v ?? new Prisma.Decimal(0);

/** `from` incluido, `to` excluido. Sin periodo = todo el tiempo. */
export async function getMetrics(adminId: string, period?: { from: Date; to: Date } | null): Promise<Metrics> {
  await requirePermission(adminId, "VIEW_METRICS");
  const range = period ? { gte: period.from, lt: period.to } : undefined; // undefined = sin filtro

  const [
    usersTotal, newUsers, balances, depPending, wdPending,
    dep, wd, byMode, pveWon, pveLost, fees,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { createdAt: range } }),
    prisma.user.aggregate({ _sum: { balance: true } }),
    prisma.depositRequest.count({ where: { status: "PENDING" } }),
    prisma.withdrawalRequest.aggregate({ where: { status: "PENDING" }, _sum: { amount: true }, _count: true }),
    prisma.depositRequest.aggregate({ where: { status: "APPROVED", reviewedAt: range }, _sum: { creditsApproved: true }, _count: true }),
    prisma.withdrawalRequest.aggregate({ where: { status: "PAID", reviewedAt: range }, _sum: { amount: true }, _count: true }),
    prisma.match.groupBy({ by: ["mode"], where: { status: "FINISHED", finishedAt: range }, _count: true }),
    // Contra La Casa: si ella gana, se queda con la apuesta del jugador; si pierde, paga una igual.
    prisma.match.aggregate({ where: { status: "FINISHED", mode: "PVE", houseWon: true, finishedAt: range }, _sum: { betAmount: true } }),
    prisma.match.aggregate({ where: { status: "FINISHED", mode: "PVE", houseWon: false, finishedAt: range }, _sum: { betAmount: true } }),
    prisma.match.aggregate({ where: { status: "FINISHED", mode: "PVP", finishedAt: range }, _sum: { feeAmount: true } }),
  ]);

  const pve = dec(pveWon._sum.betAmount).minus(dec(pveLost._sum.betAmount));
  const pvp = dec(fees._sum.feeAmount);
  const count = (mode: "PVE" | "PVP") => byMode.find((r) => r.mode === mode)?._count ?? 0;

  return {
    now: {
      users: usersTotal,
      circulating: dec(balances._sum.balance).toString(),
      depositsPending: depPending,
      withdrawalsPending: wdPending._count,
      withdrawalsPendingAmount: dec(wdPending._sum.amount).toString(),
    },
    period: {
      newUsers,
      matches: { finished: count("PVE") + count("PVP"), pve: count("PVE"), pvp: count("PVP") },
      deposits: { approved: dec(dep._sum.creditsApproved).toString(), count: dep._count },
      withdrawals: { paid: dec(wd._sum.amount).toString(), count: wd._count },
      house: { pveProfit: pve.toString(), pvpFees: pvp.toString(), total: pve.plus(pvp).toString() },
    },
    days: period ? await dailyBreakdown(period) : [],
  };
}

/** Agrupa por día de República Dominicana lo ocurrido en el periodo (solo días con actividad). */
async function dailyBreakdown(period: { from: Date; to: Date }): Promise<DayRow[]> {
  const [matches, deposits, withdrawals, users] = await Promise.all([
    prisma.match.findMany({
      where: { status: "FINISHED", finishedAt: { gte: period.from, lt: period.to } },
      select: { finishedAt: true, mode: true, houseWon: true, betAmount: true, feeAmount: true },
    }),
    prisma.depositRequest.findMany({
      where: { status: "APPROVED", reviewedAt: { gte: period.from, lt: period.to } },
      select: { reviewedAt: true, creditsApproved: true },
    }),
    prisma.withdrawalRequest.findMany({
      where: { status: "PAID", reviewedAt: { gte: period.from, lt: period.to } },
      select: { reviewedAt: true, amount: true },
    }),
    prisma.user.findMany({ where: { createdAt: { gte: period.from, lt: period.to } }, select: { createdAt: true } }),
  ]);

  const rows = new Map<string, { matches: number; deposits: Prisma.Decimal; withdrawals: Prisma.Decimal; newUsers: number; house: Prisma.Decimal }>();
  const row = (d: Date | null) => {
    const key = dayKeyOf((d ?? period.from).getTime());
    let r = rows.get(key);
    if (!r) rows.set(key, (r = { matches: 0, deposits: dec(null), withdrawals: dec(null), newUsers: 0, house: dec(null) }));
    return r;
  };
  for (const m of matches) {
    const r = row(m.finishedAt);
    r.matches++;
    if (m.mode === "PVE") {
      if (m.houseWon === true) r.house = r.house.plus(m.betAmount);
      else if (m.houseWon === false) r.house = r.house.minus(m.betAmount);
    } else r.house = r.house.plus(dec(m.feeAmount));
  }
  for (const d of deposits) {
    const r = row(d.reviewedAt);
    r.deposits = r.deposits.plus(dec(d.creditsApproved));
  }
  for (const w of withdrawals) {
    const r = row(w.reviewedAt);
    r.withdrawals = r.withdrawals.plus(w.amount);
  }
  for (const u of users) row(u.createdAt).newUsers++;

  return [...rows.entries()]
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([day, r]) => ({ day, matches: r.matches, deposits: r.deposits.toString(), withdrawals: r.withdrawals.toString(), newUsers: r.newUsers, house: r.house.toString() }));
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
