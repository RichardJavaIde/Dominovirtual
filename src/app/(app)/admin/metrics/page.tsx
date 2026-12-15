import Link from "next/link";
import { Suspense } from "react";
import { Button, Card, Spinner } from "@/components/ui";
import { requireAdmin } from "@/lib/admin-guard";
import { dayKeyOf, formatDay, periodPresets, resolvePeriod } from "@/lib/date-range";
import { formatMoney } from "@/lib/format";
import { getMetrics } from "@/server/admin-control";

type Params = { desde?: string; hasta?: string; mes?: string };

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card className="!p-3">
      <p className="text-xs text-ivory-dim">{label}</p>
      <p className="text-lg font-bold tabular-nums">{value}</p>
      {hint && <p className="text-xs text-ivory-dim">{hint}</p>}
    </Card>
  );
}

const signed = (v: string) => `${Number(v) < 0 ? "−" : ""}${formatMoney(Math.abs(Number(v)))}`;
const dateInput =
  "block min-h-11 w-full rounded-xl border border-felt-700 bg-felt-950 px-3 text-base text-ivory focus:border-gold focus:outline-none";
const chip = (active: boolean) =>
  `inline-flex min-h-11 items-center rounded-full border px-4 text-sm ${active ? "border-gold bg-gold/15 font-semibold text-gold" : "border-felt-700 text-ivory-dim"}`;

async function Content({ searchParams }: { searchParams: Promise<Params> }) {
  const user = await requireAdmin("VIEW_METRICS");
  const params = await searchParams;
  const period = resolvePeriod(params);
  const m = await getMetrics(user.id, period);
  const today = dayKeyOf(Date.now());
  const presets = periodPresets();
  const isPreset = (p: { desde: string; hasta: string }) => !params.mes && period?.desde === p.desde && period?.hasta === p.hasta;
  const house = m.period.house;

  const title = !period
    ? "Todo el tiempo"
    : period.days === 1
      ? formatDay(period.desde)
      : `${formatDay(period.desde)} – ${formatDay(period.hasta)} (${period.days} días)`;

  return (
    <div className="space-y-4">
      <Card className="space-y-3">
        <p className="text-sm font-medium">Periodo</p>
        <div className="flex flex-wrap gap-2">
          {presets.map((p) => (
            <Link key={p.label} href={`/admin/metrics?desde=${p.desde}&hasta=${p.hasta}`} className={chip(isPreset(p))}>
              {p.label}
            </Link>
          ))}
          <Link href="/admin/metrics" className={chip(!period)}>
            Todo
          </Link>
        </div>
        <form method="get" className="space-y-2">
          <p className="text-xs text-ivory-dim">Un día (pon solo «Desde») o varios días (desde – hasta):</p>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1 text-xs text-ivory-dim">
              Desde
              <input type="date" name="desde" required max={today} defaultValue={period?.desde} className={dateInput} />
            </label>
            <label className="space-y-1 text-xs text-ivory-dim">
              Hasta
              <input type="date" name="hasta" max={today} defaultValue={period && period.days > 1 ? period.hasta : undefined} className={dateInput} />
            </label>
          </div>
          <Button type="submit" full>
            Ver ese periodo
          </Button>
        </form>
        <form method="get" className="space-y-2">
          <label className="block space-y-1 text-xs text-ivory-dim">
            Un mes entero
            <input type="month" name="mes" required max={today.slice(0, 7)} defaultValue={params.mes} className={dateInput} />
          </label>
          <Button type="submit" full>
            Ver ese mes
          </Button>
        </form>
      </Card>

      <div>
        <h2 className="font-semibold">{title}</h2>
        {period?.clamped && <p className="text-xs text-gold">El periodo máximo es de 366 días: se muestran los últimos.</p>}
        <p className="text-xs text-ivory-dim">Los días se cuentan en hora de República Dominicana.</p>
      </div>

      <section className="space-y-2">
        <h2 className="font-semibold">Actividad</h2>
        <div className="grid grid-cols-2 gap-2">
          <Stat label="Partidas terminadas" value={String(m.period.matches.finished)} hint={`${m.period.matches.pve} vs La Casa · ${m.period.matches.pvp} PvP`} />
          <Stat label="Ganancia de la casa" value={signed(house.total)} hint="Comisiones + partidas vs La Casa" />
          <Stat label="Recargas aprobadas" value={formatMoney(m.period.deposits.approved)} hint={`${m.period.deposits.count} recarga${m.period.deposits.count === 1 ? "" : "s"}`} />
          <Stat label="Retiros pagados" value={formatMoney(m.period.withdrawals.paid)} hint={`${m.period.withdrawals.count} retiro${m.period.withdrawals.count === 1 ? "" : "s"}`} />
          <Stat label="Vs La Casa" value={signed(house.pveProfit)} hint="Negativo = los jugadores ganaron" />
          <Stat label="Comisiones PvP" value={formatMoney(house.pvpFees)} />
          <Stat label="Usuarios nuevos" value={String(m.period.newUsers)} />
        </div>
      </section>

      {period && (
        <section className="space-y-2">
          <h2 className="font-semibold">Por día</h2>
          {m.days.length === 0 ? (
            <p className="text-sm text-ivory-dim">No hubo actividad en este periodo.</p>
          ) : (
            <ul className="space-y-2">
              {m.days.map((d) => (
                <li key={d.day}>
                  <Card className="!p-3">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="font-medium">{formatDay(d.day)}</p>
                      <p className={`text-sm font-bold tabular-nums ${Number(d.house) < 0 ? "text-danger" : "text-ok"}`}>{signed(d.house)}</p>
                    </div>
                    <p className="mt-1 text-xs text-ivory-dim">
                      {d.matches} partida{d.matches === 1 ? "" : "s"} · recargas {formatMoney(d.deposits)} · retiros {formatMoney(d.withdrawals)} · {d.newUsers} nuevo{d.newUsers === 1 ? "" : "s"}
                    </p>
                  </Card>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-ivory-dim">El número de la derecha es la ganancia de la casa ese día.</p>
        </section>
      )}

      <section className="space-y-2">
        <h2 className="font-semibold">Ahora</h2>
        <p className="text-xs text-ivory-dim">Estado actual: no cambia con el periodo.</p>
        <div className="grid grid-cols-2 gap-2">
          <Stat label="Usuarios" value={String(m.now.users)} />
          <Stat label="Créditos en circulación" value={formatMoney(m.now.circulating)} hint="Saldo total de los usuarios" />
          <Stat label="Recargas pendientes" value={String(m.now.depositsPending)} />
          <Stat label="Retiros pendientes" value={String(m.now.withdrawalsPending)} hint={formatMoney(m.now.withdrawalsPendingAmount)} />
        </div>
      </section>
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: Promise<Params> }) {
  return (
    <div className="space-y-4">
      <div>
        <Link href="/admin" className="inline-block min-h-11 py-3 text-sm text-gold">
          ← Administración
        </Link>
        <h1 className="text-xl font-bold">Métricas</h1>
      </div>
      <Suspense fallback={<Spinner className="mx-auto mt-8 block size-8" />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
