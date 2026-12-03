"use client";

import { useState, type FormEvent } from "react";
import { saveBankAccountAction } from "@/app/(app)/wallet/actions";
import { BANKS } from "@/server/banks";
import { Button, Card, Input } from "./ui";

const selectCls =
  "mt-1 block min-h-11 w-full rounded-xl border border-felt-700 bg-felt-950 px-3 text-base text-ivory focus:border-gold focus:outline-none";

/** Datos bancarios donde se depositan los retiros. Basta con registrarlos (sin verificación de un admin). */
export function BankAccountForm({ onSaved, onCancel }: { onSaved: () => void; onCancel?: () => void }) {
  const [bankCode, setBankCode] = useState<string>(BANKS[0].code);
  const [accountType, setAccountType] = useState("SAVINGS");
  const [accountNumber, setAccountNumber] = useState("");
  const [holderName, setHolderName] = useState("");
  const [holderDocument, setHolderDocument] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await saveBankAccountAction({ bankCode, accountType, accountNumber, holderName, holderDocument });
    setBusy(false);
    if (res.ok) onSaved();
    else setError(res.error);
  }

  return (
    <Card>
      <form onSubmit={submit} className="space-y-3">
        <h2 className="font-semibold">Tus datos bancarios</h2>
        <p className="text-sm text-ivory-dim">Aquí te depositaremos tus retiros. Revisa que estén correctos.</p>
        <label className="block text-sm text-ivory-dim">
          Banco
          <select value={bankCode} onChange={(e) => setBankCode(e.target.value)} className={selectCls}>
            {BANKS.map((b) => (
              <option key={b.code} value={b.code}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm text-ivory-dim">
          Tipo de cuenta
          <select value={accountType} onChange={(e) => setAccountType(e.target.value)} className={selectCls}>
            <option value="SAVINGS">Ahorros</option>
            <option value="CHECKING">Corriente</option>
          </select>
        </label>
        <Input label="Número de cuenta" inputMode="numeric" autoComplete="off" value={accountNumber} onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, ""))} required />
        <Input label="Nombre del titular" autoComplete="off" value={holderName} onChange={(e) => setHolderName(e.target.value)} required />
        <Input label="Cédula del titular" inputMode="numeric" autoComplete="off" placeholder="000-0000000-0" value={holderDocument} onChange={(e) => setHolderDocument(e.target.value)} required />
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex gap-2">
          {onCancel && (
            <Button type="button" variant="ghost" onClick={onCancel}>
              Cancelar
            </Button>
          )}
          <Button type="submit" full disabled={busy}>
            {busy ? "Guardando…" : "Guardar datos"}
          </Button>
        </div>
      </form>
    </Card>
  );
}
