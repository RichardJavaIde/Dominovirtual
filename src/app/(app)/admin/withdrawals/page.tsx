import Link from "next/link";
import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import { requireAdmin } from "@/lib/admin-guard";
import { AdminQueue } from "@/components/admin-queue";

async function Content() {
  await requireAdmin("REVIEW_WITHDRAWALS");
  return <AdminQueue kind="withdrawals" />;
}

export default function Page() {
  return (
    <div className="space-y-4">
      <div>
        <Link href="/admin" className="inline-block min-h-11 py-3 text-sm text-gold">
          ← Administración
        </Link>
        <h1 className="text-xl font-bold">Retiros</h1>
      </div>
      <Suspense fallback={<Spinner className="mx-auto mt-8 block size-8" />}>
        <Content />
      </Suspense>
    </div>
  );
}
