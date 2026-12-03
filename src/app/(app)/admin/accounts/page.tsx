import Link from "next/link";
import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import { requireAdmin } from "@/lib/admin-guard";
import { AccountsManager } from "@/components/accounts-manager";
import { listAllPlatformAccounts } from "@/server/admin-queries";

async function Content() {
  const user = await requireAdmin("MANAGE_BANK_ACCOUNTS");
  return <AccountsManager accounts={await listAllPlatformAccounts(user.id)} />;
}

export default function Page() {
  return (
    <div className="space-y-4">
      <div>
        <Link href="/admin" className="inline-block min-h-11 py-3 text-sm text-gold">
          ← Administración
        </Link>
        <h1 className="text-xl font-bold">Cuentas de la plataforma</h1>
      </div>
      <Suspense fallback={<Spinner className="mx-auto mt-8 block size-8" />}>
        <Content />
      </Suspense>
    </div>
  );
}
