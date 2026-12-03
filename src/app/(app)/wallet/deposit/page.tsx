import { Suspense } from "react";
import { DepositForm, type PlatformAccountView } from "@/components/deposit-form";
import { Spinner } from "@/components/ui";
import { bankName } from "@/server/banks";
import { getConfig } from "@/server/ledger";
import { listActivePlatformAccounts } from "@/server/wallet";

async function DepositContent() {
  const [accounts, cfg] = await Promise.all([listActivePlatformAccounts(), getConfig()]);
  const view: PlatformAccountView[] = accounts.map((a) => ({
    id: a.id,
    bank: bankName(a.bankCode),
    accountType: a.accountType,
    accountNumber: a.accountNumber,
    holderName: a.holderName,
  }));
  return <DepositForm accounts={view} min={cfg.minDeposit.toString()} max={cfg.maxDeposit.toString()} />;
}

export default function DepositPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">Recargar créditos</h1>
      <Suspense fallback={<Spinner className="mx-auto mt-8 block size-8" />}>
        <DepositContent />
      </Suspense>
    </div>
  );
}
