import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import { WithdrawForm } from "@/components/withdraw-form";
import { auth } from "@/lib/auth";
import { bankName } from "@/server/banks";
import { getBankAccount, getWallet } from "@/server/wallet";

async function WithdrawContent() {
  const session = await auth();
  if (!session?.user?.id) redirect("/");
  const [w, bank] = await Promise.all([getWallet(session.user.id), getBankAccount(session.user.id)]);
  return (
    <WithdrawForm
      // Solo viaja lo necesario: el número de cuenta completo y la cédula NO salen del servidor.
      bank={bank ? { bank: bankName(bank.bankCode), accountType: bank.accountType, last4: bank.accountNumber.slice(-4), holderName: bank.holderName } : null}
      withdrawable={w.withdrawable.toString()}
      dailyRemaining={w.dailyRemaining.toString()}
      min={w.limits.minWithdrawal.toString()}
      maxPerRequest={w.limits.maxWithdrawalPerRequest.toString()}
      needsDeposit={w.limits.withdrawRequiresDeposit && !w.hasApprovedDeposit}
    />
  );
}

export default function WithdrawPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">Retirar créditos</h1>
      <Suspense fallback={<Spinner className="mx-auto mt-8 block size-8" />}>
        <WithdrawContent />
      </Suspense>
    </div>
  );
}
