import Link from "next/link";
import { Suspense } from "react";
import { Badge, Card, Spinner } from "@/components/ui";
import { requireAdmin } from "@/lib/admin-guard";
import { getPendingCounts } from "@/server/admin-queries";

/**
 * Centro de administración. Cada tarjeta solo aparece si el admin tiene el permiso.
 * La lectura de sesión + BD va en su propio <Suspense> (el del layout no cubre las navegaciones).
 */
async function AdminHub() {
  const user = await requireAdmin();
  const counts = await getPendingCounts(user.id);
  const sections = [
    { href: "/admin/deposits", title: "Recargas", text: "Revisa comprobantes y acredita créditos", pending: counts.deposits },
    { href: "/admin/withdrawals", title: "Retiros", text: "Deposita y marca los retiros solicitados", pending: counts.withdrawals },
    { href: "/admin/accounts", title: "Cuentas de la plataforma", text: "Dónde transfieren los usuarios", pending: null, show: user.permissions.includes("MANAGE_BANK_ACCOUNTS") },
    { href: "/admin/metrics", title: "Métricas", text: "Usuarios, dinero y ganancia de la casa", pending: null, show: user.permissions.includes("VIEW_METRICS") },
    { href: "/admin/config", title: "Configuración", text: "Límites, comisiones, tiempos y bonos", pending: null, show: user.permissions.includes("MANAGE_CONFIG") },
    { href: "/admin/audit", title: "Auditoría", text: "Quién hizo qué y cuándo", pending: null, show: user.permissions.includes("MANAGE_ADMINS") },
    { href: "/admin/users", title: "Usuarios", text: "Buscar usuarios, ajustar créditos y dar permisos", pending: null, show: user.permissions.includes("MANAGE_ADMINS") || user.permissions.includes("MANAGE_CREDITS") },
  ].filter((s) => s.show ?? s.pending !== null);

  return (
    <div className="space-y-3">
      <h1 className="text-xl font-bold">Administración</h1>
      {sections.length === 0 && (
        <Card>
          <p className="text-sm text-ivory-dim">Tu usuario es administrador pero todavía no tiene permisos asignados. Pide a quien administra los accesos que te los configure.</p>
        </Card>
      )}
      {sections.map((s) => (
        <Link key={s.href} href={s.href} className="block">
          <Card className="flex items-center justify-between gap-3 active:bg-felt-800">
            <div>
              <p className="font-semibold">{s.title}</p>
              <p className="text-sm text-ivory-dim">{s.text}</p>
            </div>
            {s.pending !== null && s.pending > 0 && <Badge tone="warn">{s.pending} pendiente{s.pending === 1 ? "" : "s"}</Badge>}
          </Card>
        </Link>
      ))}
    </div>
  );
}

export default function AdminPage() {
  return (
    <Suspense fallback={<Spinner className="mx-auto mt-8 block size-8" />}>
      <AdminHub />
    </Suspense>
  );
}
