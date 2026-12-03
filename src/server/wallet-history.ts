/**
 * Lecturas del historial del propio usuario, con paginación por cursor.
 * Cursor = id del último elemento recibido: más estable que "página N" cuando entran filas nuevas.
 * Todo se serializa a texto (montos) y ISO (fechas) para viajar al navegador sin perder precisión.
 */
import { prisma } from "@/lib/prisma";
import { type DateRange, rangeStart } from "@/lib/date-range";
import { bankName } from "./banks";

export const PAGE_SIZE = 15;
export const HISTORY_KINDS = ["transactions", "deposits", "withdrawals"] as const;
export type HistoryKind = (typeof HISTORY_KINDS)[number];

export interface TxItem {
  id: string;
  type: string;
  amount: string; // con signo: + entra, − sale
  balanceAfter: string;
  note: string | null;
  createdAt: string;
}
export interface DepositItem {
  id: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  amountDeclared: string;
  creditsApproved: string | null;
  reference: string | null;
  rejectReason: string | null;
  adminNote: string | null;
  createdAt: string;
}
export interface WithdrawalItem {
  id: string;
  status: "PENDING" | "PAID" | "REJECTED" | "CANCELLED";
  amount: string;
  bank: string;
  last4: string;
  paymentReference: string | null;
  rejectReason: string | null;
  createdAt: string;
}
export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

/** Filtro de fecha opcional sobre createdAt. */
const mine = (userId: string, range?: DateRange) => {
  const from = rangeStart(range);
  return from ? { userId, createdAt: { gte: from } } : { userId };
};

const ORDER = [{ createdAt: "desc" as const }, { id: "desc" as const }];

function paginate<T extends { id: string }, R>(rows: T[], map: (r: T) => R): Page<R> {
  const more = rows.length > PAGE_SIZE;
  const slice = more ? rows.slice(0, PAGE_SIZE) : rows;
  return { items: slice.map(map), nextCursor: more ? slice[slice.length - 1].id : null };
}
const cursorArgs = (cursor?: string): { cursor?: { id: string }; skip?: number } => (cursor ? { cursor: { id: cursor }, skip: 1 } : {});

export async function getTransactionsPage(userId: string, cursor?: string, range?: DateRange): Promise<Page<TxItem>> {
  const rows = await prisma.transaction.findMany({ where: mine(userId, range), orderBy: ORDER, take: PAGE_SIZE + 1, ...cursorArgs(cursor) });
  return paginate(rows, (t) => ({
    id: t.id,
    type: t.type,
    amount: t.amount.toString(),
    balanceAfter: t.balanceAfter.toString(),
    // Las notas de ajustes manuales son internas del admin: no se muestran al usuario.
    note: t.type.startsWith("ADMIN_") ? null : t.note,
    createdAt: t.createdAt.toISOString(),
  }));
}

export async function getDepositsPage(userId: string, cursor?: string, range?: DateRange): Promise<Page<DepositItem>> {
  const rows = await prisma.depositRequest.findMany({ where: mine(userId, range), orderBy: ORDER, take: PAGE_SIZE + 1, ...cursorArgs(cursor) });
  return paginate(rows, (d) => ({
    id: d.id,
    status: d.status,
    amountDeclared: d.amountDeclared.toString(),
    creditsApproved: d.creditsApproved?.toString() ?? null,
    reference: d.reference,
    rejectReason: d.rejectReason,
    adminNote: d.adminNote,
    createdAt: d.createdAt.toISOString(),
  }));
}

export async function getWithdrawalsPage(userId: string, cursor?: string, range?: DateRange): Promise<Page<WithdrawalItem>> {
  const rows = await prisma.withdrawalRequest.findMany({ where: mine(userId, range), orderBy: ORDER, take: PAGE_SIZE + 1, ...cursorArgs(cursor) });
  return paginate(rows, (w) => ({
    id: w.id,
    status: w.status,
    amount: w.amount.toString(),
    bank: bankName(w.bankCode),
    last4: w.accountNumber.slice(-4),
    paymentReference: w.paymentReference,
    rejectReason: w.rejectReason,
    createdAt: w.createdAt.toISOString(),
  }));
}
