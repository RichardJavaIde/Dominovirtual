import Link from "next/link";
import { Suspense } from "react";
import { ConfigForm } from "@/components/config-form";
import { Spinner } from "@/components/ui";
import { requireAdmin } from "@/lib/admin-guard";
import { getConfigForAdmin } from "@/server/admin-control";

async function Content() {
  const user = await requireAdmin("MANAGE_CONFIG");
  return <ConfigForm initial={await getConfigForAdmin(user.id)} />;
}

export default function Page() {
  return (
    <div className="space-y-4">
      <div>
        <Link href="/admin" className="inline-block min-h-11 py-3 text-sm text-gold">
          ← Administración
        </Link>
        <h1 className="text-xl font-bold">Configuración</h1>
        <p className="text-sm text-ivory-dim">Los cambios aplican a las partidas y solicitudes nuevas. Cada cambio queda en la auditoría.</p>
      </div>
      <Suspense fallback={<Spinner className="mx-auto mt-8 block size-8" />}>
        <Content />
      </Suspense>
    </div>
  );
}
