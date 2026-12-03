import Link from "next/link";
import { Suspense } from "react";
import { Card, Spinner } from "@/components/ui";
import { requireAdmin } from "@/lib/admin-guard";
import { formatMoney } from "@/lib/format";
import { getMetrics } from "@/server/admin-control";

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card className="!p-3">
      <p className="text-xs text-ivory-dim">{label}</p>
      <p className="text-lg font-bold tabular-nums">{value}</p>
      {hint && <p className="text-xs text-ivory-dim">{hint}</p>}
    </Card>
  );
}

async function Content() {
  const user = await requireAdmin("VIEW_METRICS");
  const m = await getMetrics(user.id);
  const profit = Number(m.house.total);
  return (
    <div className="space-y-4">
      <section className="space-y-2">
        <h2 className="font-semibold">Plataforma</h2>
        <div className="grid grid-cols-2 gap-2">
          <Stat label="Usuarios" value={String(m.users.total)} hint={`${m.users.newWeek} nuevos en 7 días`} />
          <Stat label="Créditos en circulación" value={formatMoney(m.circulating)} hint="Saldo total de los usuarios" />
          <Stat label="Partidas terminadas" value={String(m.matches.finished)} hint={`${m.matches.today} hoy`} />
          <Stat label="Ganancia de la casa" value={`${profit < 0 ? "−" : ""}${formatMoney(Math.abs(profit))}`} hint="Comisiones + partidas vs La Casa" />
        </div>
      </section>
      <section className="space-y-2">
        <h2 className="font-semibold">Dinero</h2>
        <div className="grid grid-cols-2 gap-2">
          <Stat label="Recargas aprobadas" value={formatMoney(m.deposits.approvedTotal)} hint={`${formatMoney(m.deposits.approvedToday)} hoy`} />
          <Stat label="Retiros pagados" value={formatMoney(m.withdrawals.paidTotal)} hint={`${formatMoney(m.withdrawals.paidToday)} hoy`} />
          <Stat label="Recargas pendientes" value={String(m.deposits.pending)} />
          <Stat label="Retiros pendientes" value={String(m.withdrawals.pending)} hint={formatMoney(m.withdrawals.pendingAmount)} />
        </div>
      </section>
      <section className="space-y-2">
        <h2 className="font-semibold">Detalle de la casa</h2>
        <div className="grid grid-cols-2 gap-2">
          <Stat label="Vs La Casa" value={formatMoney(m.house.pveProfit)} hint="Negativo = los jugadores ganaron" />
          <Stat label="Comisiones PvP" value={formatMoney(m.house.pvpFees)} />
        </div>
      </section>
    </div>
  );
}

export default function Page() {
  return (
    <div className="space-y-4">
      <div>
        <Link href="/admin" className="inline-block min-h-11 py-3 text-sm text-gold">
          ← Administración
        </Link>
        <h1 className="text-xl font-bold">Métricas</h1>
      </div>
      <Suspense fallback={<Spinner className="mx-auto mt-8 block size-8" />}>
        <Content />
      </Suspense>
    </div>
  );
}
