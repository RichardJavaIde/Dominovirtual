/**
 * Lecturas del panel de dinero para admins. CADA función comprueba el permiso en la BD
 * (nunca confiar en que el cliente ocultó un botón) y devuelve datos ya serializados.
 */
import { prisma } from "@/lib/prisma";
import { bankName } from "./banks";
import { ForbiddenError, requirePermission } from "./permissions";
import { PAGE_SIZE, type Page } from "./wallet-history";

export const DEPOSIT_STATUSES = ["PENDING", "APPROVED", "REJECTED"] as const;
export const WITHDRAWAL_STATUSES = ["PENDING", "PAID", "REJECTED"] as const;
export type DepositStatusFilter = (typeof DEPOSIT_STATUSES)[number];
export type WithdrawalStatusFilter = (typeof WITHDRAWAL_STATUSES)[number];

interface Person {
  name: string | null;
  email: string;
}
export interface AdminDepositItem {
  id: string;
  status: DepositStatusFilter;
  createdAt: string;
  amountDeclared: string;
  creditsApproved: string | null;
  reference: string | null;
  rejectReason: string | null;
  adminNote: string | null;
  user: Person;
  account: { bank: string; accountType: "SAVINGS" | "CHECKING"; accountNumber: string; holderName: string } | null;
  reviewer: string | null;
  reviewedAt: string | null;
}
export interface AdminWithdrawalItem {
  id: string;
  status: WithdrawalStatusFilter | "CANCELLED";
  createdAt: string;
  amount: string;
  user: Person;
  bank: string;
  accountType: "SAVINGS" | "CHECKING";
  accountNumber: string;
  holderName: string;
  holderDocument: string;
  paymentReference: string | null;
  rejectReason: string | null;
  reviewer: string | null;
  reviewedAt: string | null;
}

const label = (p: Person) => p.name ?? p.email;
const cursorArgs = (cursor?: string): { cursor?: { id: string }; skip?: number } => (cursor ? { cursor: { id: cursor }, skip: 1 } : {});

async function reviewerNames(ids: (string | null)[]) {
  const list = [...new Set(ids.filter((x): x is string => !!x))];
  const users = list.length ? await prisma.user.findMany({ where: { id: { in: list } }, select: { id: true, name: true, email: true } }) : [];
  return new Map(users.map((u) => [u.id, label(u)]));
}

/** Pendientes: las más antiguas primero (cola FIFO). Atendidas: las más recientes primero. */
const order = (status: string) => {
  const dir = status === "PENDING" ? ("asc" as const) : ("desc" as const);
  return [{ createdAt: dir }, { id: dir }];
};

const clean = (q?: string) => q?.trim().slice(0, 60) || undefined;
const byUser = (q: string) => ({ user: { is: { OR: [{ name: { contains: q, mode: "insensitive" as const } }, { email: { contains: q, mode: "insensitive" as const } }] } } });

/** Búsqueda en recargas: por usuario (nombre o correo), referencia o código de la solicitud. */
function searchDeposits(raw?: string) {
  const q = clean(raw);
  if (!q) return {};
  return { OR: [byUser(q), { reference: { contains: q, mode: "insensitive" as const } }, { id: { startsWith: q } }] };
}
/** Búsqueda en retiros: por usuario, titular o número de cuenta, referencia de pago o código. */
function searchWithdrawals(raw?: string) {
  const q = clean(raw);
  if (!q) return {};
  return {
    OR: [
      byUser(q),
      { holderName: { contains: q, mode: "insensitive" as const } },
      { accountNumber: { contains: q } },
      { paymentReference: { contains: q, mode: "insensitive" as const } },
      { id: { startsWith: q } },
    ],
  };
}

export async function getAdminDepositsPage(adminId: string, status: DepositStatusFilter, cursor?: string, q?: string): Promise<Page<AdminDepositItem>> {
  await requirePermission(adminId, "REVIEW_DEPOSITS");
  const rows = await prisma.depositRequest.findMany({
    where: { status, ...searchDeposits(q) },
    orderBy: order(status),
    take: PAGE_SIZE + 1,
    include: { user: { select: { name: true, email: true } } },
    ...cursorArgs(cursor),
  });
  const more = rows.length > PAGE_SIZE;
  const slice = more ? rows.slice(0, PAGE_SIZE) : rows;
  const accIds = [...new Set(slice.map((r) => r.platformAccountId).filter((x): x is string => !!x))];
  const [accs, names] = await Promise.all([
    accIds.length ? prisma.platformBankAccount.findMany({ where: { id: { in: accIds } } }) : [],
    reviewerNames(slice.map((r) => r.reviewedById)),
  ]);
  const accMap = new Map(accs.map((a) => [a.id, a]));
  const items = slice.map<AdminDepositItem>((d) => {
    const a = d.platformAccountId ? accMap.get(d.platformAccountId) : undefined;
    return {
      id: d.id,
      status: d.status,
      createdAt: d.createdAt.toISOString(),
      amountDeclared: d.amountDeclared.toString(),
      creditsApproved: d.creditsApproved?.toString() ?? null,
      reference: d.reference,
      rejectReason: d.rejectReason,
      adminNote: d.adminNote,
      user: d.user,
      account: a ? { bank: bankName(a.bankCode), accountType: a.accountType, accountNumber: a.accountNumber, holderName: a.holderName } : null,
      reviewer: d.reviewedById ? (names.get(d.reviewedById) ?? null) : null,
      reviewedAt: d.reviewedAt?.toISOString() ?? null,
    };
  });
  return { items, nextCursor: more ? slice[slice.length - 1].id : null };
}

export async function getAdminWithdrawalsPage(adminId: string, status: WithdrawalStatusFilter, cursor?: string, q?: string): Promise<Page<AdminWithdrawalItem>> {
  await requirePermission(adminId, "REVIEW_WITHDRAWALS");
  const rows = await prisma.withdrawalRequest.findMany({
    where: { status, ...searchWithdrawals(q) },
    orderBy: order(status),
    take: PAGE_SIZE + 1,
    include: { user: { select: { name: true, email: true } } },
    ...cursorArgs(cursor),
  });
  const more = rows.length > PAGE_SIZE;
  const slice = more ? rows.slice(0, PAGE_SIZE) : rows;
  const names = await reviewerNames(slice.map((r) => r.reviewedById));
  const items = slice.map<AdminWithdrawalItem>((w) => ({
    id: w.id,
    status: w.status,
    createdAt: w.createdAt.toISOString(),
    amount: w.amount.toString(),
    user: w.user,
    bank: bankName(w.bankCode),
    accountType: w.accountType,
    accountNumber: w.accountNumber,
    holderName: w.holderName,
    holderDocument: w.holderDocument,
    paymentReference: w.paymentReference,
    rejectReason: w.rejectReason,
    reviewer: w.reviewedById ? (names.get(w.reviewedById) ?? null) : null,
    reviewedAt: w.reviewedAt?.toISOString() ?? null,
  }));
  return { items, nextCursor: more ? slice[slice.length - 1].id : null };
}

export interface PlatformAccountAdminView {
  id: string;
  bankCode: string;
  bank: string;
  accountType: "SAVINGS" | "CHECKING";
  accountNumber: string;
  holderName: string;
  holderDocument: string | null;
  active: boolean;
}

export async function listAllPlatformAccounts(adminId: string): Promise<PlatformAccountAdminView[]> {
  await requirePermission(adminId, "MANAGE_BANK_ACCOUNTS");
  const rows = await prisma.platformBankAccount.findMany({ orderBy: [{ active: "desc" }, { createdAt: "asc" }] });
  return rows.map((a) => ({
    id: a.id, bankCode: a.bankCode, bank: bankName(a.bankCode), accountType: a.accountType,
    accountNumber: a.accountNumber, holderName: a.holderName, holderDocument: a.holderDocument, active: a.active,
  }));
}

/** Cuántas solicitudes pendientes hay, solo de lo que este admin puede atender. */
export async function getPendingCounts(adminId: string) {
  const me = await prisma.user.findUnique({ where: { id: adminId }, select: { role: true, permissions: true } });
  if (!me || me.role !== "ADMIN") throw new ForbiddenError();
  const [deposits, withdrawals] = await Promise.all([
    me.permissions.includes("REVIEW_DEPOSITS") ? prisma.depositRequest.count({ where: { status: "PENDING" } }) : null,
    me.permissions.includes("REVIEW_WITHDRAWALS") ? prisma.withdrawalRequest.count({ where: { status: "PENDING" } }) : null,
  ]);
  return { deposits, withdrawals }; // null = no tiene permiso para esa cola
}
