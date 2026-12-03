/**
 * Billetera: recargas con comprobante, retiros, ajustes manuales, permisos de admin y configuración.
 * Reglas de oro:
 *  - Todo el dinero se mueve dentro de prisma.$transaction y deja una fila en Transaction.
 *  - Toda solicitud se "reclama" con updateMany condicional (PENDING → estado final): no se puede atender dos veces.
 *  - Cada acción de un admin comprueba su permiso EN LA BD y deja un AuditLog.
 *  - Un admin no puede atender sus propias solicitudes.
 *  - El saldo retirable = balance − bonusBalance (el bono se juega pero no se retira).
 */
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { BANK_CODES, bankName } from "./banks";
import { type Tx, getConfig, record, resetConfigCache } from "./ledger";
import { esc, money } from "./mailer";
import { notify } from "./notify";
import { PERMISSIONS, requirePermission } from "./permissions";
import { deleteProof, saveProof } from "./storage";

const D = Prisma.Decimal;
type Decimal = Prisma.Decimal;
const TX_OPTS = { maxWait: 10_000, timeout: 30_000 };

/** Error con mensaje seguro para mostrar al usuario. */
export class WalletError extends Error {}

export function parseMoney(v: unknown, label = "El monto"): Decimal {
  let d: Decimal;
  try {
    d = new D(v as Prisma.Decimal.Value);
  } catch {
    throw new WalletError(`${label} no es válido`);
  }
  if (!d.isFinite() || d.lte(0)) throw new WalletError(`${label} debe ser mayor que 0`);
  if (!d.equals(d.toDecimalPlaces(2))) throw new WalletError(`${label} admite máximo 2 decimales`);
  if (d.gt(100_000_000)) throw new WalletError(`${label} es demasiado grande`);
  return d;
}

const audit = (tx: Tx, actorId: string, action: string, entity: string, entityId: string | null, data?: Prisma.InputJsonValue) =>
  tx.auditLog.create({ data: { actorId, action, entity, entityId, data } });

// ================================================================ resumen

export async function getWallet(userId: string) {
  const [u, cfg, used, deposits] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { balance: true, bonusBalance: true } }),
    getConfig(),
    withdrawnLast24h(prisma, userId),
    prisma.depositRequest.count({ where: { userId, status: "APPROVED" } }),
  ]);
  const withdrawable = u.balance.minus(u.bonusBalance);
  return {
    balance: u.balance,
    bonusBalance: u.bonusBalance,
    withdrawable,
    withdrawnLast24h: used,
    dailyRemaining: D.max(cfg.maxWithdrawalPerDay.minus(used), 0),
    hasApprovedDeposit: deposits > 0,
    limits: {
      minDeposit: cfg.minDeposit,
      maxDeposit: cfg.maxDeposit,
      minWithdrawal: cfg.minWithdrawal,
      maxWithdrawalPerRequest: cfg.maxWithdrawalPerRequest,
      maxWithdrawalPerDay: cfg.maxWithdrawalPerDay,
      withdrawRequiresDeposit: cfg.withdrawRequiresDeposit,
    },
  };
}

async function withdrawnLast24h(db: Tx | typeof prisma, userId: string): Promise<Decimal> {
  const r = await db.withdrawalRequest.aggregate({
    where: { userId, status: { in: ["PENDING", "PAID"] }, createdAt: { gte: new Date(Date.now() - 24 * 3600_000) } },
    _sum: { amount: true },
  });
  return r._sum.amount ?? new D(0);
}

// ============================================================ datos bancarios

export const bankAccountSchema = z.object({
  bankCode: z.enum(BANK_CODES),
  accountType: z.enum(["SAVINGS", "CHECKING"]),
  accountNumber: z.string().trim().regex(/^\d{6,20}$/, "El número de cuenta debe tener entre 6 y 20 dígitos"),
  holderName: z.string().trim().min(3, "Nombre del titular muy corto").max(80),
  holderDocument: z
    .string()
    .trim()
    .transform((s) => s.replace(/[-\s]/g, ""))
    .pipe(z.string().regex(/^\d{11}$/, "La cédula debe tener 11 dígitos")),
});

export const getBankAccount = (userId: string) => prisma.bankAccount.findUnique({ where: { userId } });

/** Basta con que el usuario la registre (sin verificación de un admin). */
export async function saveBankAccount(userId: string, input: unknown) {
  const data = parseOrThrow(bankAccountSchema, input);
  return prisma.bankAccount.upsert({ where: { userId }, create: { userId, ...data }, update: data });
}

function parseOrThrow<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const r = schema.safeParse(input);
  if (!r.success) throw new WalletError(r.error.issues[0]?.message ?? "Datos inválidos");
  return r.data;
}

// ======================================================== cuentas de la plataforma

export const platformAccountSchema = bankAccountSchema.omit({ holderDocument: true }).extend({
  holderDocument: z.string().trim().max(20).optional(),
  active: z.boolean().default(true),
});

export const listActivePlatformAccounts = () =>
  prisma.platformBankAccount.findMany({ where: { active: true }, orderBy: { createdAt: "asc" } });

export async function upsertPlatformAccount(adminId: string, input: unknown, id?: string) {
  await requirePermission(adminId, "MANAGE_BANK_ACCOUNTS");
  const data = parseOrThrow(platformAccountSchema, input);
  return prisma.$transaction(async (tx) => {
    const acc = id
      ? await tx.platformBankAccount.update({ where: { id }, data })
      : await tx.platformBankAccount.create({ data });
    await audit(tx, adminId, id ? "PLATFORM_ACCOUNT_UPDATED" : "PLATFORM_ACCOUNT_CREATED", "PlatformBankAccount", acc.id, data);
    return acc;
  }, TX_OPTS);
}

// ================================================================= recargas

export async function createDeposit(
  userId: string,
  input: { amount: unknown; reference?: string; platformAccountId: string; file: Buffer },
) {
  const cfg = await getConfig();
  const amount = parseMoney(input.amount, "El monto transferido");
  if (amount.lt(cfg.minDeposit)) throw new WalletError(`La recarga mínima es ${money(cfg.minDeposit)}`);
  if (amount.gt(cfg.maxDeposit)) throw new WalletError(`La recarga máxima es ${money(cfg.maxDeposit)}`);
  const reference = input.reference?.trim().slice(0, 60) || null;

  const target = await prisma.platformBankAccount.findFirst({ where: { id: input.platformAccountId, active: true } });
  if (!target) throw new WalletError("Elige la cuenta a la que transferiste");
  const pending = await prisma.depositRequest.count({ where: { userId, status: "PENDING" } });
  if (pending >= cfg.maxPendingDeposits) {
    throw new WalletError(`Ya tienes ${pending} recargas pendientes. Espera a que las revisen`);
  }

  const proof = await saveProof(input.file); // valida tipo y tamaño por los bytes reales
  try {
    const dep = await prisma.depositRequest.create({
      data: { userId, platformAccountId: target.id, amountDeclared: amount, reference, proofKey: proof.key, proofMime: proof.mime },
      include: { user: { select: { email: true, name: true } } },
    });
    notify({
      to: { userId },
      type: "DEPOSIT_RECEIVED",
      subject: "Recibimos tu solicitud de recarga",
      title: "Recarga en revisión",
      lines: [
        `Recibimos tu comprobante por <b>${money(amount)}</b>.`,
        "Un administrador lo revisará y te avisaremos cuando se acrediten tus créditos.",
      ],
    });
    notify({
      to: { admins: "REVIEW_DEPOSITS" },
      type: "DEPOSIT_PENDING",
      subject: "Nueva solicitud de recarga",
      title: "Recarga pendiente",
      lines: [`<b>${esc(dep.user.name ?? dep.user.email)}</b> declara haber transferido <b>${money(amount)}</b>.`],
      link: "/admin/deposits",
    });
    return dep;
  } catch (e) {
    await deleteProof(proof.key); // no dejamos archivos huérfanos
    throw e;
  }
}

export type DepositDecision =
  | { action: "approve"; credits: unknown; note?: string }
  | { action: "reject"; reason: string };

/** El admin define cuántos créditos se acreditan (puede diferir de lo que el usuario declaró). */
export async function reviewDeposit(adminId: string, id: string, decision: DepositDecision) {
  await requirePermission(adminId, "REVIEW_DEPOSITS");
  const dep = await prisma.depositRequest.findUnique({ where: { id }, include: { user: { select: { email: true, name: true } } } });
  if (!dep) throw new WalletError("Solicitud no encontrada");
  if (dep.userId === adminId) throw new WalletError("No puedes atender tu propia solicitud");

  if (decision.action === "approve") {
    const cfg = await getConfig();
    const credits = parseMoney(decision.credits, "Los créditos a acreditar");
    if (credits.gt(cfg.maxDeposit)) throw new WalletError(`No se pueden acreditar más de ${money(cfg.maxDeposit)} por recarga`);
    const note = decision.note?.trim().slice(0, 200) || null;

    await prisma.$transaction(async (tx) => {
      const claimed = await tx.depositRequest.updateMany({
        where: { id, status: "PENDING" },
        data: { status: "APPROVED", creditsApproved: credits, reviewedById: adminId, reviewedAt: new Date(), adminNote: note },
      });
      if (claimed.count === 0) throw new WalletError("Esta solicitud ya fue atendida");
      await tx.user.update({ where: { id: dep.userId }, data: { balance: { increment: credits } } });
      await record(tx, {
        userId: dep.userId, type: "DEPOSIT", amount: credits, key: `deposit:${id}`, adminId,
        note: `Recarga aprobada${dep.reference ? ` (ref. ${dep.reference})` : ""}`,
      });
      await audit(tx, adminId, "DEPOSIT_APPROVED", "DepositRequest", id, { declared: dep.amountDeclared.toString(), credited: credits.toString() });
    }, TX_OPTS);

    notify({
      to: { userId: dep.userId },
      type: "DEPOSIT_APPROVED",
      subject: "Recarga aprobada",
      title: "¡Recarga aprobada!",
      lines: [
        `Se acreditaron <b>${money(credits)}</b> a tu cuenta.`,
        ...(credits.equals(dep.amountDeclared) ? [] : [`Nota: declaraste ${money(dep.amountDeclared)}.`]),
        ...(note ? [`Mensaje del administrador: ${esc(note)}`] : []),
      ],
    });
  } else {
    const reason = decision.reason?.trim();
    if (!reason || reason.length < 3) throw new WalletError("Indica el motivo del rechazo");
    await prisma.$transaction(async (tx) => {
      const claimed = await tx.depositRequest.updateMany({
        where: { id, status: "PENDING" },
        data: { status: "REJECTED", rejectReason: reason.slice(0, 200), reviewedById: adminId, reviewedAt: new Date() },
      });
      if (claimed.count === 0) throw new WalletError("Esta solicitud ya fue atendida");
      await audit(tx, adminId, "DEPOSIT_REJECTED", "DepositRequest", id, { reason });
    }, TX_OPTS);
    notify({
      to: { userId: dep.userId },
      type: "DEPOSIT_REJECTED",
      subject: "Recarga rechazada",
      title: "Tu recarga no pudo aprobarse",
      lines: [`Motivo: ${esc(reason)}`, "Puedes enviar una nueva solicitud con un comprobante legible."],
    });
  }
  return prisma.depositRequest.findUniqueOrThrow({ where: { id } });
}

// ================================================================== retiros

export async function createWithdrawal(userId: string, amountRaw: unknown) {
  const amount = parseMoney(amountRaw, "El monto a retirar");
  const cfg = await getConfig();
  if (amount.lt(cfg.minWithdrawal)) throw new WalletError(`El retiro mínimo es ${money(cfg.minWithdrawal)}`);
  if (amount.gt(cfg.maxWithdrawalPerRequest)) throw new WalletError(`El retiro máximo por solicitud es ${money(cfg.maxWithdrawalPerRequest)}`);

  const w = await prisma.$transaction(async (tx) => {
    // Serializa las solicitudes del mismo usuario: dos retiros simultáneos no pueden saltarse los límites.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${userId}))`;

    const bank = await tx.bankAccount.findUnique({ where: { userId } });
    if (!bank) throw new WalletError("Registra tus datos bancarios antes de retirar");
    if (cfg.withdrawRequiresDeposit && (await tx.depositRequest.count({ where: { userId, status: "APPROVED" } })) === 0) {
      throw new WalletError("Necesitas al menos una recarga aprobada para poder retirar");
    }
    const used = await withdrawnLast24h(tx, userId);
    if (used.plus(amount).gt(cfg.maxWithdrawalPerDay)) {
      const left = D.max(cfg.maxWithdrawalPerDay.minus(used), 0);
      throw new WalletError(`Superas el límite diario de retiro. Hoy te quedan ${money(left)}`);
    }

    // Solo el saldo retirable (sin bono). La condición va en el UPDATE: sin carreras.
    const n = await tx.$executeRaw`UPDATE "User" SET balance = balance - ${amount.toFixed(2)}::numeric WHERE id = ${userId} AND balance - "bonusBalance" >= ${amount.toFixed(2)}::numeric`;
    if (n === 0) throw new WalletError("Saldo retirable insuficiente (los bonos no se pueden retirar)");

    const created = await tx.withdrawalRequest.create({
      data: {
        userId, amount,
        bankCode: bank.bankCode, accountType: bank.accountType, accountNumber: bank.accountNumber,
        holderName: bank.holderName, holderDocument: bank.holderDocument,
      },
      include: { user: { select: { email: true, name: true } } },
    });
    await record(tx, { userId, type: "WITHDRAW_HOLD", amount: amount.negated(), key: `wd-hold:${created.id}`, note: "Retiro solicitado (monto retenido)" });
    return created;
  }, TX_OPTS);

  notify({
    to: { userId },
    type: "WITHDRAWAL_RECEIVED",
    subject: "Solicitud de retiro recibida",
    title: "Retiro en proceso",
    lines: [
      `Retiramos <b>${money(amount)}</b> de tu saldo y lo depositaremos en tu cuenta de <b>${esc(bankName(w.bankCode))}</b> terminada en <b>${esc(w.accountNumber.slice(-4))}</b>.`,
      "Te avisaremos cuando se realice el depósito.",
    ],
  });
  notify({
    to: { admins: "REVIEW_WITHDRAWALS" },
    type: "WITHDRAWAL_PENDING",
    subject: "Nueva solicitud de retiro",
    title: "Retiro pendiente",
    lines: [`<b>${esc(w.user.name ?? w.user.email)}</b> solicita retirar <b>${money(amount)}</b>.`],
    link: "/admin/withdrawals",
  });
  return w;
}

/** Devuelve el monto retenido al saldo (rechazo o cancelación). */
async function releaseHold(tx: Tx, w: { id: string; userId: string; amount: Decimal }, adminId: string | undefined, note: string) {
  await tx.user.update({ where: { id: w.userId }, data: { balance: { increment: w.amount } } });
  await record(tx, { userId: w.userId, type: "WITHDRAW_RELEASE", amount: w.amount, key: `wd-release:${w.id}`, adminId, note });
}

export type WithdrawalDecision = { action: "pay"; reference: string } | { action: "reject"; reason: string };

export async function reviewWithdrawal(adminId: string, id: string, decision: WithdrawalDecision) {
  await requirePermission(adminId, "REVIEW_WITHDRAWALS");
  const w = await prisma.withdrawalRequest.findUnique({ where: { id }, include: { user: { select: { email: true, name: true } } } });
  if (!w) throw new WalletError("Solicitud no encontrada");
  if (w.userId === adminId) throw new WalletError("No puedes atender tu propia solicitud");

  if (decision.action === "pay") {
    const reference = decision.reference?.trim();
    if (!reference || reference.length < 3) throw new WalletError("Indica el número de referencia de la transferencia");
    await prisma.$transaction(async (tx) => {
      const claimed = await tx.withdrawalRequest.updateMany({
        where: { id, status: "PENDING" },
        data: { status: "PAID", paymentReference: reference.slice(0, 60), reviewedById: adminId, reviewedAt: new Date() },
      });
      if (claimed.count === 0) throw new WalletError("Esta solicitud ya fue atendida");
      await audit(tx, adminId, "WITHDRAWAL_PAID", "WithdrawalRequest", id, { reference, amount: w.amount.toString() });
    }, TX_OPTS); // el saldo ya se retuvo al solicitar: aquí no se mueve nada
    notify({
      to: { userId: w.userId },
      type: "WITHDRAWAL_PAID",
      subject: "Retiro depositado",
      title: "¡Retiro realizado!",
      lines: [
        `Depositamos <b>${money(w.amount)}</b> en tu cuenta de ${esc(bankName(w.bankCode))} (••••${esc(w.accountNumber.slice(-4))}).`,
        `Referencia: <b>${esc(reference)}</b>`,
      ],
    });
  } else {
    const reason = decision.reason?.trim();
    if (!reason || reason.length < 3) throw new WalletError("Indica el motivo del rechazo");
    await prisma.$transaction(async (tx) => {
      const claimed = await tx.withdrawalRequest.updateMany({
        where: { id, status: "PENDING" },
        data: { status: "REJECTED", rejectReason: reason.slice(0, 200), reviewedById: adminId, reviewedAt: new Date() },
      });
      if (claimed.count === 0) throw new WalletError("Esta solicitud ya fue atendida");
      await releaseHold(tx, w, adminId, "Retiro rechazado: monto devuelto");
      await audit(tx, adminId, "WITHDRAWAL_REJECTED", "WithdrawalRequest", id, { reason });
    }, TX_OPTS);
    notify({
      to: { userId: w.userId },
      type: "WITHDRAWAL_REJECTED",
      subject: "Retiro rechazado",
      title: "Tu retiro no pudo realizarse",
      lines: [`Motivo: ${esc(reason)}`, `Devolvimos <b>${money(w.amount)}</b> a tu saldo.`],
    });
  }
  return prisma.withdrawalRequest.findUniqueOrThrow({ where: { id } });
}

/** El usuario cancela su retiro mientras siga pendiente. */
export async function cancelWithdrawal(userId: string, id: string) {
  await prisma.$transaction(async (tx) => {
    const claimed = await tx.withdrawalRequest.updateMany({ where: { id, userId, status: "PENDING" }, data: { status: "CANCELLED", reviewedAt: new Date() } });
    if (claimed.count === 0) throw new WalletError("No se puede cancelar: ya fue atendido o no existe");
    const w = await tx.withdrawalRequest.findUniqueOrThrow({ where: { id } });
    await releaseHold(tx, w, undefined, "Retiro cancelado por el usuario");
  }, TX_OPTS);
}

// ======================================================== ajustes manuales

export async function manualAdjust(adminId: string, userId: string, kind: "DEPOSIT" | "WITHDRAW", amountRaw: unknown, note: string) {
  await requirePermission(adminId, "MANAGE_CREDITS");
  if (adminId === userId) throw new WalletError("No puedes ajustar tu propio saldo");
  const amount = parseMoney(amountRaw);
  const why = note?.trim();
  if (!why || why.length < 3) throw new WalletError("Indica el motivo del ajuste");

  return prisma.$transaction(async (tx) => {
    if (kind === "DEPOSIT") {
      await tx.user.update({ where: { id: userId }, data: { balance: { increment: amount } } });
    } else {
      // Si el descuento deja el saldo por debajo del bono, el bono se recorta para mantener la invariante.
      const n = await tx.$executeRaw`UPDATE "User" SET balance = balance - ${amount.toFixed(2)}::numeric, "bonusBalance" = LEAST("bonusBalance", balance - ${amount.toFixed(2)}::numeric) WHERE id = ${userId} AND balance >= ${amount.toFixed(2)}::numeric`;
      if (n === 0) throw new WalletError("El usuario no tiene saldo suficiente");
    }
    await record(tx, {
      userId, adminId, note: why.slice(0, 200),
      type: kind === "DEPOSIT" ? "ADMIN_DEPOSIT" : "ADMIN_WITHDRAW",
      amount: kind === "DEPOSIT" ? amount : amount.negated(),
      key: `admin-adjust:${crypto.randomUUID()}`,
    });
    await audit(tx, adminId, kind === "DEPOSIT" ? "ADMIN_DEPOSIT" : "ADMIN_WITHDRAW", "User", userId, { amount: amount.toString(), note: why });
    return tx.user.findUniqueOrThrow({ where: { id: userId }, select: { balance: true, bonusBalance: true } });
  }, TX_OPTS);
}

// ========================================================== admins y permisos

/** Convierte a alguien en admin (o lo degrada) y fija exactamente qué puede hacer. */
export async function setAdminAccess(actorId: string, targetId: string, access: { role: "USER" | "ADMIN"; permissions: string[] }) {
  await requirePermission(actorId, "MANAGE_ADMINS");
  if (actorId === targetId) throw new WalletError("No puedes cambiar tus propios permisos");
  const perms = [...new Set(access.permissions)];
  const invalid = perms.filter((p) => !(PERMISSIONS as readonly string[]).includes(p));
  if (invalid.length) throw new WalletError(`Permisos desconocidos: ${invalid.join(", ")}`);
  const permissions = access.role === "ADMIN" ? (perms as (typeof PERMISSIONS)[number][]) : [];

  return prisma.$transaction(async (tx) => {
    // Candado: dos cambios de acceso a la vez se atienden uno tras otro, así la comprobación de abajo no se burla.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(8040001)`;
    if (!(await tx.user.findUnique({ where: { id: targetId }, select: { id: true } }))) throw new WalletError("Usuario no encontrado");
    const u = await tx.user.update({ where: { id: targetId }, data: { role: access.role, permissions } });
    // Siempre debe quedar alguien que pueda administrar accesos; si no, se deshace todo el cambio.
    const managers = await tx.user.count({ where: { role: "ADMIN", permissions: { has: "MANAGE_ADMINS" } } });
    if (managers === 0) throw new WalletError("Debe quedar al menos un administrador con permiso para gestionar accesos");
    await audit(tx, actorId, "ADMIN_ACCESS_CHANGED", "User", targetId, { role: access.role, permissions });
    return u;
  }, TX_OPTS);
}

// ============================================================== configuración

const pct = z.number().min(0).max(100);
const bet = z.number().positive().max(100_000_000);
export const configPatchSchema = z
  .object({
    houseRtpPercent: pct,
    pvpFeePercent: z.number().min(0).max(50),
    disconnectTimeoutSec: z.number().int().min(5).max(600),
    turnTimeoutSec: z.number().int().min(0).max(600),
    houseMinBet: bet,
    houseMaxBet: bet,
    pvpMinBet: bet,
    welcomeBonus: z.number().min(0).max(100_000),
    minDeposit: bet,
    maxDeposit: bet,
    maxPendingDeposits: z.number().int().min(1).max(20),
    minWithdrawal: bet,
    maxWithdrawalPerRequest: bet,
    maxWithdrawalPerDay: bet,
    withdrawRequiresDeposit: z.boolean(),
  })
  .partial()
  .strict();

/** Edita SystemConfig desde el panel con validación de rangos y coherencia entre campos. */
export async function updateSystemConfig(adminId: string, patch: unknown) {
  await requirePermission(adminId, "MANAGE_CONFIG");
  const p = parseOrThrow(configPatchSchema, patch);
  const cur = await getConfig();
  const next = { ...cur, ...p } as Record<string, unknown>;
  const n = (k: string) => Number(next[k]);
  if (n("houseMaxBet") < n("houseMinBet")) throw new WalletError("La apuesta máxima vs La Casa no puede ser menor que la mínima");
  if (n("maxDeposit") < n("minDeposit")) throw new WalletError("La recarga máxima no puede ser menor que la mínima");
  if (n("maxWithdrawalPerRequest") < n("minWithdrawal")) throw new WalletError("El retiro máximo no puede ser menor que el mínimo");
  if (n("maxWithdrawalPerDay") < n("maxWithdrawalPerRequest")) throw new WalletError("El límite diario no puede ser menor que el límite por solicitud");

  const updated = await prisma.$transaction(async (tx) => {
    const u = await tx.systemConfig.update({ where: { id: 1 }, data: p });
    await audit(tx, adminId, "CONFIG_UPDATED", "SystemConfig", "1", JSON.parse(JSON.stringify({ before: pick(cur, p), after: p })));
    return u;
  }, TX_OPTS);
  resetConfigCache();
  return updated;
}

const pick = (obj: object, like: object) =>
  Object.fromEntries(Object.keys(like).map((k) => [k, String((obj as Record<string, unknown>)[k])]));
