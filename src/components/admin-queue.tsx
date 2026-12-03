"use client";

import { errorText, readApiError } from "@/lib/api-error";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  approveDepositAction, payWithdrawalAction, rejectDepositAction, rejectWithdrawalAction, type ActionResult,
} from "@/app/(app)/admin/actions";
import { formatDateTime, formatMoney, timeAgo } from "@/lib/format";
import { ACCOUNT_TYPES, DEPOSIT_STATUS, WITHDRAWAL_STATUS } from "@/lib/wallet-labels";
import type { AdminDepositItem, AdminWithdrawalItem } from "@/server/admin-queries";
import type { Page } from "@/server/wallet-history";
import { CopyButton } from "./copy-button";
import { SearchBar, useDebounced } from "./filters";
import { useNotifications } from "./notifications-provider";
import { Badge, Button, Card, Input, Spinner } from "./ui";

type Kind = "deposits" | "withdrawals";
const TABS: Record<Kind, { status: string; label: string }[]> = {
  deposits: [
    { status: "PENDING", label: "Pendientes" },
    { status: "APPROVED", label: "Aprobadas" },
    { status: "REJECTED", label: "Rechazadas" },
  ],
  withdrawals: [
    { status: "PENDING", label: "Pendientes" },
    { status: "PAID", label: "Pagados" },
    { status: "REJECTED", label: "Rechazados" },
  ],
};

export function AdminQueue({ kind }: { kind: Kind }) {
  const [status, setStatus] = useState("PENDING");
  const [text, setText] = useState("");
  const q = useDebounced(text.trim());
  return (
    <section className="space-y-3">
      <div role="tablist" className="grid grid-cols-3 gap-1 rounded-xl bg-felt-900 p-1">
        {TABS[kind].map((t) => (
          <button
            key={t.status}
            role="tab"
            aria-selected={status === t.status}
            onClick={() => setStatus(t.status)}
            className={`min-h-11 rounded-lg text-sm ${status === t.status ? "bg-felt-700 font-semibold text-ivory" : "text-ivory-dim"}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <SearchBar
        label="Buscar solicitudes"
        placeholder={kind === "deposits" ? "Buscar por nombre, correo o referencia" : "Buscar por nombre, correo, cuenta o referencia"}
        value={text}
        onChange={setText}
      />
      <QueueList key={`${kind}-${status}-${q}`} kind={kind} status={status} q={q} />
    </section>
  );
}

function QueueList({ kind, status, q }: { kind: Kind; status: string; q: string }) {
  const router = useRouter();
  const { lastLive } = useNotifications();
  const [items, setItems] = useState<unknown[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadTick, setReloadTick] = useState(0);

  const fetchPage = useCallback(
    async (cursor?: string) => {
      const qs = new URLSearchParams({ kind, status, ...(q ? { q } : {}), ...(cursor ? { cursor } : {}) });
      const r = await fetch(`/api/admin/queue?${qs}`, { cache: "no-store" });
      if (!r.ok) throw new Error(await readApiError(r));
      return (await r.json()) as Page<unknown>;
    },
    [kind, status, q],
  );

  // Primera página al montar; se repite si llega un aviso en vivo (solicitud nueva) o tras atender una.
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

  const onDone = () => {
    setReloadTick((t) => t + 1);
    router.refresh(); // actualiza los contadores del centro de administración
  };

  return (
    <div className="space-y-3">
      {items.length === 0 && !loading && !error && <p className="py-8 text-center text-sm text-ivory-dim">{q ? "No hay resultados para esa búsqueda" : "No hay nada en esta lista"}</p>}
      {kind === "deposits" && (items as AdminDepositItem[]).map((d) => <DepositCard key={d.id} d={d} onDone={onDone} />)}
      {kind === "withdrawals" && (items as AdminWithdrawalItem[]).map((w) => <WithdrawalCard key={w.id} w={w} onDone={onDone} />)}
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

function Field({ label, value, copy }: { label: string; value: string; copy?: string }) {
  return (
    <div className="flex items-center justify-between gap-2 text-sm">
      <span className="text-ivory-dim">{label}</span>
      <span className="flex min-w-0 items-center">
        <span className="truncate text-right">{value}</span>
        {copy !== undefined && <CopyButton text={copy} label="Copiar" />}
      </span>
    </div>
  );
}

/** Mini-formulario que se abre dentro de la tarjeta para confirmar una decisión. */
function Decision({
  title, label, placeholder, confirm, tone = "primary", optional = false, onSubmit, onCancel, children,
}: {
  title: string; label: string; placeholder?: string; confirm: string; tone?: "primary" | "danger"; optional?: boolean;
  onSubmit: (value: string) => Promise<ActionResult>; onCancel: () => void; children?: React.ReactNode;
}) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="mt-3 space-y-3 rounded-xl bg-felt-950 p-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        const res = await onSubmit(value);
        if (!res.ok) {
          setError(res.error);
          setBusy(false);
        }
      }}
    >
      <p className="font-medium">{title}</p>
      {children}
      <Input label={label} placeholder={placeholder} value={value} onChange={(e) => setValue(e.target.value)} required={!optional} />
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>
          Volver
        </Button>
        <Button type="submit" variant={tone} full disabled={busy || (!optional && !value.trim())}>
          {busy ? "Procesando…" : confirm}
        </Button>
      </div>
    </form>
  );
}

function DepositCard({ d, onDone }: { d: AdminDepositItem; onDone: () => void }) {
  const [mode, setMode] = useState<null | "approve" | "reject">(null);
  const [credits, setCredits] = useState(d.amountDeclared);
  const s = DEPOSIT_STATUS[d.status];
  return (
    <Card className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 truncate font-semibold">{d.user.name ?? d.user.email}</p>
        <Badge tone={s.tone}>{s.label}</Badge>
      </div>
      <p className="truncate text-xs text-ivory-dim">{d.user.email}</p>
      <Field label="Declara haber transferido" value={formatMoney(d.amountDeclared)} />
      {d.reference && <Field label="Referencia" value={d.reference} />}
      {d.account && <Field label="A la cuenta" value={`${d.account.bank} · ${ACCOUNT_TYPES[d.account.accountType]} ••••${d.account.accountNumber.slice(-4)}`} />}
      <p className="text-xs text-ivory-dim">
        Enviada {formatDateTime(d.createdAt)} ({timeAgo(d.createdAt)})
      </p>

      {d.status === "PENDING" ? (
        <a href={`/api/deposits/${d.id}/proof`} target="_blank" rel="noreferrer">
          {/* eslint-disable-next-line @next/next/no-img-element -- comprobante privado servido por una ruta con permisos */}
          <img src={`/api/deposits/${d.id}/proof`} alt="Comprobante de transferencia" loading="lazy" className="max-h-80 w-full rounded-xl bg-felt-950 object-contain" />
        </a>
      ) : (
        <a href={`/api/deposits/${d.id}/proof`} target="_blank" rel="noreferrer" className="inline-block min-h-11 py-3 text-sm text-gold">
          Ver comprobante
        </a>
      )}

      {d.status === "APPROVED" && <p className="text-sm text-ok">Se acreditaron {formatMoney(d.creditsApproved ?? 0)}</p>}
      {d.status === "REJECTED" && d.rejectReason && <p className="text-sm text-danger">Motivo: {d.rejectReason}</p>}
      {d.adminNote && <p className="text-sm text-ivory-dim">Nota: {d.adminNote}</p>}
      {d.reviewer && d.reviewedAt && (
        <p className="text-xs text-ivory-dim">
          Atendida por {d.reviewer} · {formatDateTime(d.reviewedAt)}
        </p>
      )}

      {d.status === "PENDING" && mode === null && (
        <div className="flex gap-2 pt-1">
          <Button full onClick={() => setMode("approve")}>
            Aprobar
          </Button>
          <Button full variant="secondary" onClick={() => setMode("reject")}>
            Rechazar
          </Button>
        </div>
      )}
      {mode === "approve" && (
        <Decision
          title="Aprobar recarga"
          label="Nota para el usuario (opcional)"
          optional
          confirm={`Acreditar ${formatMoney(credits || 0)}`}
          onCancel={() => setMode(null)}
          onSubmit={async (note) => {
            const r = await approveDepositAction(d.id, credits, note);
            if (r.ok) onDone();
            return r;
          }}
        >
          <Input label="Créditos a acreditar (según lo que realmente recibiste)" inputMode="decimal" value={credits} onChange={(e) => setCredits(e.target.value.replace(",", "."))} required />
        </Decision>
      )}
      {mode === "reject" && (
        <Decision
          title="Rechazar recarga"
          label="Motivo (lo verá el usuario)"
          placeholder="Ej.: comprobante ilegible"
          confirm="Rechazar recarga"
          tone="danger"
          onCancel={() => setMode(null)}
          onSubmit={async (reason) => {
            const r = await rejectDepositAction(d.id, reason);
            if (r.ok) onDone();
            return r;
          }}
        />
      )}
    </Card>
  );
}

function WithdrawalCard({ w, onDone }: { w: AdminWithdrawalItem; onDone: () => void }) {
  const [mode, setMode] = useState<null | "pay" | "reject">(null);
  const s = WITHDRAWAL_STATUS[w.status];
  return (
    <Card className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 truncate font-semibold">{w.user.name ?? w.user.email}</p>
        <Badge tone={s.tone}>{s.label}</Badge>
      </div>
      <p className="truncate text-xs text-ivory-dim">{w.user.email}</p>
      <Field label="Monto a depositar" value={formatMoney(w.amount)} copy={Number(w.amount).toFixed(2)} />
      <Field label="Banco" value={`${w.bank} · ${ACCOUNT_TYPES[w.accountType]}`} />
      <Field label="Cuenta" value={w.accountNumber} copy={w.accountNumber} />
      <Field label="Titular" value={w.holderName} copy={w.holderName} />
      <Field label="Cédula" value={w.holderDocument} copy={w.holderDocument} />
      <p className="text-xs text-ivory-dim">
        Solicitado {formatDateTime(w.createdAt)} ({timeAgo(w.createdAt)})
      </p>

      {w.status === "PAID" && w.paymentReference && <p className="text-sm text-ok">Referencia de pago: {w.paymentReference}</p>}
      {w.status === "REJECTED" && w.rejectReason && <p className="text-sm text-danger">Motivo: {w.rejectReason}</p>}
      {w.reviewer && w.reviewedAt && (
        <p className="text-xs text-ivory-dim">
          Atendido por {w.reviewer} · {formatDateTime(w.reviewedAt)}
        </p>
      )}

      {w.status === "PENDING" && mode === null && (
        <div className="flex gap-2 pt-1">
          <Button full onClick={() => setMode("pay")}>
            Marcar como pagado
          </Button>
          <Button full variant="secondary" onClick={() => setMode("reject")}>
            Rechazar
          </Button>
        </div>
      )}
      {mode === "pay" && (
        <Decision
          title="Confirmar pago"
          label="Número de referencia de tu transferencia"
          placeholder="Ej.: 8839201"
          confirm="Confirmar pago"
          onCancel={() => setMode(null)}
          onSubmit={async (ref) => {
            const r = await payWithdrawalAction(w.id, ref);
            if (r.ok) onDone();
            return r;
          }}
        >
          <p className="text-xs text-ivory-dim">Haz primero la transferencia en tu banco y luego confirma aquí.</p>
        </Decision>
      )}
      {mode === "reject" && (
        <Decision
          title="Rechazar retiro"
          label="Motivo (lo verá el usuario)"
          placeholder="Ej.: datos bancarios incorrectos"
          confirm="Rechazar y devolver el monto"
          tone="danger"
          onCancel={() => setMode(null)}
          onSubmit={async (reason) => {
            const r = await rejectWithdrawalAction(w.id, reason);
            if (r.ok) onDone();
            return r;
          }}
        />
      )}
    </Card>
  );
}
