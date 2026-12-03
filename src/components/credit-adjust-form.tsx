"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { adjustCreditsAction } from "@/app/(app)/admin/actions";
import { formatMoney } from "@/lib/format";
import { FilterChips } from "./filters";
import { Button, Card, Input } from "./ui";

type Kind = "DEPOSIT" | "WITHDRAW";
const KINDS: { value: Kind; label: string }[] = [
  { value: "DEPOSIT", label: "Sumar créditos" },
  { value: "WITHDRAW", label: "Restar créditos" },
];

export function CreditAdjustForm({ userId, balance }: { userId: string; balance: string }) {
  const router = useRouter();
  const [kind, setKind] = useState<Kind>("DEPOSIT");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);

  const n = Number(amount);
  const valid = Number.isFinite(n) && n > 0 && note.trim().length >= 3;
  const after = kind === "DEPOSIT" ? Number(balance) + n : Number(balance) - n;

  function review(e: FormEvent) {
    e.preventDefault();
    setError("");
    setDone("");
    if (!valid) return setError("Indica un monto mayor que 0 y el motivo (mínimo 3 letras)");
    if (after < 0) return setError("El usuario no tiene saldo suficiente para restar ese monto");
    setConfirming(true);
  }

  async function confirm() {
    setBusy(true);
    const res = await adjustCreditsAction(userId, kind, amount, note);
    setBusy(false);
    if (!res.ok) {
      setConfirming(false);
      return setError(res.error);
    }
    setDone(`Listo: ${kind === "DEPOSIT" ? "se sumaron" : "se restaron"} ${formatMoney(n)}.`);
    setConfirming(false);
    setAmount("");
    setNote("");
    router.refresh(); // la ficha vuelve a leer el saldo
  }

  return (
    <Card className="space-y-3">
      <h2 className="font-semibold">Ajustar créditos</h2>
      <form onSubmit={review} className="space-y-3">
        <FilterChips
          label="Tipo de ajuste"
          options={KINDS}
          value={kind}
          onChange={(k) => {
            setKind(k);
            setConfirming(false);
          }}
        />
        <Input
          id="adjust-amount"
          label="Monto"
          inputMode="decimal"
          placeholder="500.00"
          value={amount}
          disabled={confirming}
          onChange={(e) => setAmount(e.target.value.replace(",", "."))}
        />
        <Input id="adjust-note" label="Motivo (queda en la auditoría)" maxLength={200} value={note} disabled={confirming} onChange={(e) => setNote(e.target.value)} />
        {!confirming && (
          <Button full type="submit" variant="secondary" disabled={!amount || !note}>
            Revisar ajuste
          </Button>
        )}
      </form>

      {confirming && (
        <div className="space-y-3 rounded-xl border border-gold p-3">
          <p className="text-sm">
            Vas a {kind === "DEPOSIT" ? "sumar" : "restar"} <b>{formatMoney(n)}</b>. El saldo pasará de {formatMoney(balance)} a <b>{formatMoney(after)}</b>.
          </p>
          <p className="break-words text-sm text-ivory-dim">Motivo: {note.trim()}</p>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="ghost" onClick={() => setConfirming(false)} disabled={busy}>
              Volver
            </Button>
            <Button variant={kind === "WITHDRAW" ? "danger" : "primary"} onClick={() => void confirm()} disabled={busy}>
              {busy ? "Aplicando…" : "Confirmar"}
            </Button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {done && (
        <p role="status" className="text-sm text-ok">
          {done}
        </p>
      )}
    </Card>
  );
}
