import Link from "next/link";
import { Suspense } from "react";
import { AuditList } from "@/components/audit-list";
import { Spinner } from "@/components/ui";
import { requireAdmin } from "@/lib/admin-guard";

async function Content({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireAdmin("MANAGE_ADMINS");
  const { q } = await searchParams;
  return <AuditList initialQuery={(q ?? "").slice(0, 60)} />;
}

export default function Page({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  return (
    <div className="space-y-4">
      <div>
        <Link href="/admin" className="inline-block min-h-11 py-3 text-sm text-gold">
          ← Administración
        </Link>
        <h1 className="text-xl font-bold">Auditoría</h1>
        <p className="text-sm text-ivory-dim">Quién hizo qué y cuándo. Lo más reciente primero.</p>
      </div>
      <Suspense fallback={<Spinner className="mx-auto mt-8 block size-8" />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
