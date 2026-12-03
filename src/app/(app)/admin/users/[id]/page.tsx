import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { AccessForm } from "@/components/access-form";
import { CreditAdjustForm } from "@/components/credit-adjust-form";
import { Badge, Card, Spinner } from "@/components/ui";
import { getCurrentUser } from "@/lib/current-user";
import { formatDateTime, formatMoney } from "@/lib/format";
import { TX_LABELS } from "@/lib/wallet-labels";
import { getUserDetail } from "@/server/admin-users";
import { ForbiddenError } from "@/server/permissions";

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-felt-950 p-3">
      <p className="text-xs text-ivory-dim">{label}</p>
      <p className="font-semibold tabular-nums">{value}</p>
    </div>
  );
}

async function Content({ params }: { params: Promise<{ id: string }> }) {
  const me = await getCurrentUser();
  if (me?.role !== "ADMIN") redirect("/play");
  const { id } = await params;
  let u;
  try {
    u = await getUserDetail(me.id, id);
  } catch (e) {
    if (e instanceof ForbiddenError) redirect("/admin");
    throw e;
  }
  if (!u) notFound();

  return (
    <div className="space-y-4">
      <div>
        <h1 className="break-words text-xl font-bold">{u.name ?? u.email}</h1>
        {u.name && <p className="break-all text-sm text-ivory-dim">{u.email}</p>}
        <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ivory-dim">
          {u.role === "ADMIN" && <Badge tone="warn">Admin</Badge>}
          {u.can.isSelf && <Badge>Eres tú</Badge>}
          Registrado el {formatDateTime(u.createdAt)}
        </p>
      </div>

      <Card className="space-y-3">
        <h2 className="font-semibold">Resumen</h2>
        <div className="grid grid-cols-2 gap-2">
          <Stat label="Saldo total" value={formatMoney(u.balance)} />
          <Stat label="Retirable" value={formatMoney(u.withdrawable)} />
          <Stat label="Saldo de bono" value={formatMoney(u.bonusBalance)} />
          <Stat label="Partidas jugadas" value={String(u.matchesPlayed)} />
          <Stat label="Recargas pendientes" value={String(u.pendingDeposits)} />
          <Stat label="Retiros pendientes" value={String(u.pendingWithdrawals)} />
        </div>
      </Card>

      {u.can.adjust && !u.can.isSelf && <CreditAdjustForm userId={u.id} balance={u.balance} />}
      {u.can.adjust && u.can.isSelf && (
        <Card>
          <p className="text-sm text-ivory-dim">No puedes ajustar tu propio saldo. Pide a otro administrador que lo haga.</p>
        </Card>
      )}

      {u.can.access && u.permissions && (
        // key: si los permisos cambian en el servidor, el formulario arranca de nuevo con los valores reales
        <AccessForm key={`${u.role}|${u.permissions.join()}`} userId={u.id} initialRole={u.role} initialPermissions={u.permissions} locked={u.can.isSelf} />
      )}

      <section className="space-y-2">
        <h2 className="font-semibold">Últimos movimientos</h2>
        {u.recent.length === 0 && <p className="text-sm text-ivory-dim">Todavía no tiene movimientos</p>}
        {u.recent.map((t) => {
          const n = Number(t.amount);
          return (
            <Card key={t.id} className="flex items-center justify-between gap-3 !p-3">
              <div className="min-w-0">
                <p className="font-medium">{TX_LABELS[t.type] ?? t.type}</p>
                <p className="text-xs text-ivory-dim">{formatDateTime(t.createdAt)}</p>
                {t.note && <p className="break-words text-xs text-ivory-dim">{t.note}</p>}
              </div>
              <p className={`shrink-0 font-semibold tabular-nums ${n >= 0 ? "text-ok" : "text-danger"}`}>
                {n >= 0 ? "+" : "−"}
                {formatMoney(Math.abs(n))}
              </p>
            </Card>
          );
        })}
        {u.can.access && (
          <Link href={`/admin/audit?q=${encodeURIComponent(u.email)}`} className="inline-block min-h-11 py-3 text-sm text-gold">
            Ver su actividad en la auditoría →
          </Link>
        )}
      </section>
    </div>
  );
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="space-y-4">
      <Link href="/admin/users" className="inline-block min-h-11 py-3 text-sm text-gold">
        ← Usuarios
      </Link>
      <Suspense fallback={<Spinner className="mx-auto mt-8 block size-8" />}>
        <Content params={params} />
      </Suspense>
    </div>
  );
}
