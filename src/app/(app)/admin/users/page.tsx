import Link from "next/link";
import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import { UsersList } from "@/components/users-list";
import { getCurrentUser } from "@/lib/current-user";
import { redirect } from "next/navigation";

/** Entran quienes gestionan accesos o créditos. El servidor vuelve a comprobarlo en cada consulta. */
async function Content() {
  const user = await getCurrentUser();
  if (user?.role !== "ADMIN") redirect("/play");
  if (!user.permissions.includes("MANAGE_ADMINS") && !user.permissions.includes("MANAGE_CREDITS")) redirect("/admin");
  return <UsersList />;
}

export default function Page() {
  return (
    <div className="space-y-4">
      <div>
        <Link href="/admin" className="inline-block min-h-11 py-3 text-sm text-gold">
          ← Administración
        </Link>
        <h1 className="text-xl font-bold">Usuarios</h1>
      </div>
      <Suspense fallback={<Spinner className="mx-auto mt-8 block size-8" />}>
        <Content />
      </Suspense>
    </div>
  );
}
