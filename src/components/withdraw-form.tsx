"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { createWithdrawalAction } from "@/app/(app)/wallet/actions";
import { formatMoney } from "@/lib/format";
import { ACCOUNT_TYPES } from "@/lib/wallet-labels";
import { BankAccountForm } from "./bank-account-form";
import { Button, Card, Input } from "./ui";

export interface WithdrawFormProps {
  bank: { bank: string; accountType: keyof typeof ACCOUNT_TYPES; last4: string; holderName: string } | null;
  withdrawable: string;
  dailyRemaining: string;
  min: string;
  maxPerRequest: string;
  /** El administrador exige una recarga aprobada y el usuario aún no la tiene. */
  needsDeposit: boolean;
}

export function WithdrawForm(p: WithdrawFormProps) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Solo para mostrar: el servidor vuelve a validar todo.
  const maxNow = Math.max(0, Math.min(Number(p.withdrawable), Number(p.dailyRemaining), Number(p.maxPerRequest)));

  if (!p.bank || editing) {
    return (
      <BankAccountForm
        onSaved={() => {
          setEditing(false);
          router.refresh();
        }}
        onCancel={p.bank ? () => setEditing(false) : undefined}
      />
    );
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await createWithdrawalAction(amount);
    if (res.ok) {
      setAmount(""); // Next conserva el estado de las pantallas que dejas: se limpia antes de salir
      setBusy(false);
      router.push("/wallet");
      router.refresh();
    } else {
      setError(res.error);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Card className="flex items-center justify-between gap-3">
        <div className="text-sm">
          <p className="font-medium">
            {p.bank.bank} · {ACCOUNT_TYPES[p.bank.accountType]} ••••{p.bank.last4}
          </p>
          <p className="text-ivory-dim">{p.bank.holderName}</p>
        </div>
        <Button type="button" variant="ghost" onClick={() => setEditing(true)}>
          Cambiar
        </Button>
      </Card>

      <Card className="space-y-3">
        <dl className="space-y-1 text-sm">
          <div className="flex justify-between">
            <dt className="text-ivory-dim">Retirable</dt>
            <dd className="tabular-nums">{formatMoney(p.withdrawable)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-ivory-dim">Mínimo / máximo por retiro</dt>
            <dd className="tabular-nums">
              {formatMoney(p.min)} / {formatMoney(p.maxPerRequest)}
            </dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-ivory-dim">Te queda hoy</dt>
            <dd className="tabular-nums">{formatMoney(p.dailyRemaining)}</dd>
          </div>
        </dl>
        <p className="text-xs text-ivory-dim">El bono de bienvenida se puede jugar, pero no se retira.</p>

        {p.needsDeposit ? (
          <p className="rounded-xl bg-gold/15 p-3 text-sm text-gold">Necesitas al menos una recarga aprobada para poder retirar.</p>
        ) : (
          <>
            <Input label="Monto a retirar" inputMode="decimal" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value.replace(",", "."))} required />
            <button type="button" className="min-h-11 text-sm text-gold" onClick={() => setAmount(maxNow.toFixed(2))}>
              Retirar el máximo ({formatMoney(maxNow)})
            </button>
          </>
        )}
      </Card>

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <Button full type="submit" disabled={busy || p.needsDeposit || !amount}>
        {busy ? "Enviando…" : "Solicitar retiro"}
      </Button>
      <p className="text-center text-xs text-ivory-dim">Retenemos el monto al solicitarlo y lo depositamos en tu cuenta. Puedes cancelarlo mientras esté pendiente.</p>
    </form>
  );
}
