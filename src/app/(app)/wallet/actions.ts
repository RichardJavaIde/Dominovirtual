"use server";

import { auth } from "@/lib/auth";
import { WalletError, cancelWithdrawal, createWithdrawal, saveBankAccount } from "@/server/wallet";

export type ActionResult = { ok: true } | { ok: false; error: string };

/** Comprueba la sesión en el servidor y convierte los WalletError en mensajes seguros para el usuario. */
async function run(fn: (userId: string) => Promise<unknown>): Promise<ActionResult> {
  const session = await auth();
  if (!session?.user?.id) return { ok: false, error: "Tu sesión expiró. Vuelve a entrar" };
  try {
    await fn(session.user.id);
    return { ok: true };
  } catch (e) {
    if (e instanceof WalletError) return { ok: false, error: e.message };
    console.error("[wallet action]", e);
    return { ok: false, error: "Ocurrió un error. Intenta de nuevo" };
  }
}

export async function saveBankAccountAction(input: unknown): Promise<ActionResult> {
  return run((id) => saveBankAccount(id, input));
}
export async function createWithdrawalAction(amount: string): Promise<ActionResult> {
  return run((id) => createWithdrawal(id, amount));
}
export async function cancelWithdrawalAction(withdrawalId: string): Promise<ActionResult> {
  return run((id) => cancelWithdrawal(id, withdrawalId));
}
