"use client";

import { errorText, readApiError } from "@/lib/api-error";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { cancelWithdrawalAction } from "@/app/(app)/wallet/actions";
import { DATE_RANGES, type DateRange } from "@/lib/date-range";
import { formatMoney } from "@/lib/format";
import { DEPOSIT_STATUS, TX_LABELS, WITHDRAWAL_STATUS } from "@/lib/wallet-labels";
import type { DepositItem, HistoryKind, Page, TxItem, WithdrawalItem } from "@/server/wallet-history";
import { FilterChips } from "./filters";
import { useNotifications } from "./notifications-provider";
import { Badge, Button, Card, Spinner } from "./ui";

const TABS: { kind: HistoryKind; label: string }[] = [
  { kind: "transactions", label: "Movimientos" },
  { kind: "deposits", label: "Recargas" },
  { kind: "withdrawals", label: "Retiros" },
];

const RANGE_OPTIONS = (Object.keys(DATE_RANGES) as DateRange[]).map((k) => ({ value: k, label: DATE_RANGES[k] }));

const when = (iso: string) => new Date(iso).toLocaleString("es-DO", { dateStyle: "medium", timeStyle: "short" });

export function WalletHistory() {
  const [kind, setKind] = useState<HistoryKind>("transactions");
  const [range, setRange] = useState<DateRange>("all");
  return (
    <section aria-label="Historial" className="space-y-3">
      <div role="tablist" className="grid grid-cols-3 gap-1 rounded-xl bg-felt-900 p-1">
        {TABS.map((t) => (
          <button
            key={t.kind}
            role="tab"
            aria-selected={kind === t.kind}
            onClick={() => setKind(t.kind)}
            className={`min-h-11 rounded-lg text-sm ${kind === t.kind ? "bg-felt-700 font-semibold text-ivory" : "text-ivory-dim"}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <FilterChips label="Fecha" options={RANGE_OPTIONS} value={range} onChange={setRange} />
      {/* key: al cambiar de pestaña o de fecha la lista se monta de cero (otra consulta, otro cursor) */}
      <HistoryList key={`${kind}-${range}`} kind={kind} range={range} />
    </section>
  );
}

function HistoryList({ kind, range }: { kind: HistoryKind; range: DateRange }) {
  const router = useRouter();
  const { lastLive } = useNotifications();
  const [items, setItems] = useState<unknown[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadTick, setReloadTick] = useState(0); // al subirlo se vuelve a pedir la primera página

  const fetchPage = useCallback(
    async (cursor?: string) => {
      const qs = new URLSearchParams({ kind, range, ...(cursor ? { cursor } : {}) });
      const r = await fetch(`/api/wallet/history?${qs}`, { cache: "no-store" });
      if (!r.ok) throw new Error(await readApiError(r));
      return (await r.json()) as Page<unknown>;
    },
    [kind, range],
  );

  // Primera página al montar; se repite si llega un aviso en vivo o si se cancela un retiro.
  useEffect(() => {
    let alive = true;
    fetchPage()
      .then((p) => {
        if (!alive) return;
        setItems(p.items);
        setNext(p.nextCursor);
        setError("");
      })
      .catch((e) => alive && setError(errorText(e)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [fetchPage, lastLive?.id, reloadTick]);

  async function loadMore() {
    if (!next) return;
    setLoading(true);
    setError("");
    try {
      const p = await fetchPage(next);
      setItems((prev) => [...prev, ...p.items]);
      setNext(p.nextCursor);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }

  async function cancel(id: string) {
    const res = await cancelWithdrawalAction(id);
    if (!res.ok) return setError(res.error);
    setReloadTick((t) => t + 1);
    router.refresh(); // el monto devuelto vuelve al saldo del encabezado
  }

  return (
    <div className="space-y-2">
      {items.length === 0 && !loading && !error && <p className="py-8 text-center text-sm text-ivory-dim">{range === "all" ? "Todavía no hay nada por aquí" : "No hay nada en ese período"}</p>}
      {kind === "transactions" && (items as TxItem[]).map((t) => <TxRow key={t.id} t={t} />)}
      {kind === "deposits" && (items as DepositItem[]).map((d) => <DepositRow key={d.id} d={d} />)}
      {kind === "withdrawals" && (items as WithdrawalItem[]).map((w) => <WithdrawalRow key={w.id} w={w} onCancel={cancel} />)}

      {error && (
        <p role="alert" className="text-center text-sm text-danger">
          {error}
        </p>
      )}
      {loading && <Spinner className="mx-auto my-4 block" />}
      {next && !loading && (
        <Button variant="secondary" full onClick={() => void loadMore()}>
          Cargar más
        </Button>
      )}
    </div>
  );
}

function TxRow({ t }: { t: TxItem }) {
  const n = Number(t.amount);
  return (
    <Card className="flex items-center justify-between gap-3 !p-3">
      <div className="min-w-0">
        <p className="font-medium">{TX_LABELS[t.type] ?? t.type}</p>
        <p className="text-xs text-ivory-dim">{when(t.createdAt)}</p>
        {t.note && <p className="truncate text-xs text-ivory-dim">{t.note}</p>}
      </div>
      <div className="text-right">
        <p className={`font-semibold tabular-nums ${n >= 0 ? "text-ok" : "text-danger"}`}>
          {n >= 0 ? "+" : "−"}
          {formatMoney(Math.abs(n))}
        </p>
        <p className="text-xs text-ivory-dim">Saldo {formatMoney(t.balanceAfter)}</p>
      </div>
    </Card>
  );
}

function DepositRow({ d }: { d: DepositItem }) {
  const s = DEPOSIT_STATUS[d.status];
  return (
    <Card className="space-y-1 !p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="font-medium tabular-nums">{formatMoney(d.amountDeclared)}</p>
        <Badge tone={s.tone}>{s.label}</Badge>
      </div>
      <p className="text-xs text-ivory-dim">
        {when(d.createdAt)}
        {d.reference ? ` · Ref. ${d.reference}` : ""}
      </p>
      {d.status === "APPROVED" && d.creditsApproved && <p className="text-sm text-ok">Se acreditaron {formatMoney(d.creditsApproved)}</p>}
      {d.status === "REJECTED" && d.rejectReason && <p className="text-sm text-danger">Motivo: {d.rejectReason}</p>}
      {d.adminNote && <p className="text-sm text-ivory-dim">Mensaje: {d.adminNote}</p>}
      <a href={`/api/deposits/${d.id}/proof`} target="_blank" rel="noreferrer" className="inline-block min-h-11 py-3 text-sm text-gold">
        Ver comprobante
      </a>
    </Card>
  );
}

function WithdrawalRow({ w, onCancel }: { w: WithdrawalItem; onCancel: (id: string) => Promise<void> }) {
  const s = WITHDRAWAL_STATUS[w.status];
  const [busy, setBusy] = useState(false);
  return (
    <Card className="space-y-1 !p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="font-medium tabular-nums">{formatMoney(w.amount)}</p>
        <Badge tone={s.tone}>{s.label}</Badge>
      </div>
      <p className="text-xs text-ivory-dim">
        {when(w.createdAt)} · {w.bank} ••••{w.last4}
      </p>
      {w.status === "PAID" && w.paymentReference && <p className="text-sm text-ok">Referencia: {w.paymentReference}</p>}
      {w.status === "REJECTED" && w.rejectReason && <p className="text-sm text-danger">Motivo: {w.rejectReason}. El monto volvió a tu saldo.</p>}
      {w.status === "PENDING" && (
        <Button
          variant="ghost"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await onCancel(w.id);
            setBusy(false);
          }}
        >
          Cancelar retiro
        </Button>
      )}
    </Card>
  );
}
