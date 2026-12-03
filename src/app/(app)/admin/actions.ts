"use server";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ForbiddenError } from "@/server/permissions";
import { WalletError, manualAdjust, reviewDeposit, reviewWithdrawal, setAdminAccess, updateSystemConfig, upsertPlatformAccount } from "@/server/wallet";

export type ActionResult = { ok: true } | { ok: false; error: string };

/** Sesión + conversión de errores conocidos en mensajes. El permiso real lo exige cada función de wallet.ts. */
async function run(fn: (adminId: string) => Promise<unknown>): Promise<ActionResult> {
  const session = await auth();
  if (!session?.user?.id) return { ok: false, error: "Tu sesión expiró. Vuelve a entrar" };
  try {
    await fn(session.user.id);
    return { ok: true };
  } catch (e) {
    if (e instanceof WalletError || e instanceof ForbiddenError) return { ok: false, error: e.message };
    console.error("[admin action]", e);
    return { ok: false, error: "Ocurrió un error. Intenta de nuevo" };
  }
}

export async function approveDepositAction(id: string, credits: string, note: string): Promise<ActionResult> {
  return run((admin) => reviewDeposit(admin, id, { action: "approve", credits, note }));
}
export async function rejectDepositAction(id: string, reason: string): Promise<ActionResult> {
  return run((admin) => reviewDeposit(admin, id, { action: "reject", reason }));
}
export async function payWithdrawalAction(id: string, reference: string): Promise<ActionResult> {
  return run((admin) => reviewWithdrawal(admin, id, { action: "pay", reference }));
}
export async function rejectWithdrawalAction(id: string, reason: string): Promise<ActionResult> {
  return run((admin) => reviewWithdrawal(admin, id, { action: "reject", reason }));
}
export async function saveAccountAction(input: unknown, id?: string): Promise<ActionResult> {
  return run((admin) => upsertPlatformAccount(admin, input, id));
}
export async function setAccountActiveAction(id: string, active: boolean): Promise<ActionResult> {
  return run(async (admin) => {
    const a = await prisma.platformBankAccount.findUnique({ where: { id } });
    if (!a) throw new WalletError("Cuenta no encontrada");
    await upsertPlatformAccount(
      admin,
      { bankCode: a.bankCode, accountType: a.accountType, accountNumber: a.accountNumber, holderName: a.holderName, holderDocument: a.holderDocument ?? undefined, active },
      id,
    );
  });
}

export async function updateConfigAction(patch: unknown): Promise<ActionResult> {
  return run((admin) => updateSystemConfig(admin, patch));
}

export async function adjustCreditsAction(userId: string, kind: "DEPOSIT" | "WITHDRAW", amount: string, note: string): Promise<ActionResult> {
  if (kind !== "DEPOSIT" && kind !== "WITHDRAW") return { ok: false, error: "Tipo de ajuste inválido" };
  return run((admin) => manualAdjust(admin, userId, kind, amount, note));
}
export async function setAdminAccessAction(userId: string, role: "USER" | "ADMIN", permissions: string[]): Promise<ActionResult> {
  if (role !== "USER" && role !== "ADMIN") return { ok: false, error: "Rol inválido" };
  return run((admin) => setAdminAccess(admin, userId, { role, permissions: Array.isArray(permissions) ? permissions : [] }));
}
