"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { saveAccountAction, setAccountActiveAction } from "@/app/(app)/admin/actions";
import { ACCOUNT_TYPES } from "@/lib/wallet-labels";
import type { PlatformAccountAdminView } from "@/server/admin-queries";
import { BANKS } from "@/server/banks";
import { Badge, Button, Card, Input } from "./ui";

const selectCls =
  "mt-1 block min-h-11 w-full rounded-xl border border-felt-700 bg-felt-950 px-3 text-base text-ivory focus:border-gold focus:outline-none";

export function AccountsManager({ accounts }: { accounts: PlatformAccountAdminView[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [error, setError] = useState("");

  async function toggle(a: PlatformAccountAdminView) {
    setError("");
    const r = await setAccountActiveAction(a.id, !a.active);
    if (r.ok) router.refresh();
    else setError(r.error);
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-ivory-dim">Son las cuentas a las que los usuarios transfieren para recargar. Las desactivadas dejan de mostrarse, pero se conservan porque las recargas antiguas las usan.</p>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      {accounts.map((a) =>
        editing === a.id ? (
          <AccountForm key={a.id} account={a} onDone={() => { setEditing(null); router.refresh(); }} onCancel={() => setEditing(null)} />
        ) : (
          <Card key={a.id} className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <p className="font-semibold">
                {a.bank} · {ACCOUNT_TYPES[a.accountType]}
              </p>
              <Badge tone={a.active ? "ok" : "neutral"}>{a.active ? "Activa" : "Inactiva"}</Badge>
            </div>
            <p className="font-mono">{a.accountNumber}</p>
            <p className="text-sm text-ivory-dim">{a.holderName}</p>
            <div className="flex gap-2 pt-1">
              <Button variant="secondary" onClick={() => setEditing(a.id)}>
                Editar
              </Button>
              <Button variant="ghost" onClick={() => void toggle(a)}>
                {a.active ? "Desactivar" : "Activar"}
              </Button>
            </div>
          </Card>
        ),
      )}
      {accounts.length === 0 && <p className="py-4 text-center text-sm text-ivory-dim">Aún no hay cuentas. Crea la primera para poder recibir recargas.</p>}

      {editing === "new" ? (
        <AccountForm onDone={() => { setEditing(null); router.refresh(); }} onCancel={() => setEditing(null)} />
      ) : (
        <Button full onClick={() => setEditing("new")}>
          Nueva cuenta
        </Button>
      )}
    </div>
  );
}

function AccountForm({ account, onDone, onCancel }: { account?: PlatformAccountAdminView; onDone: () => void; onCancel: () => void }) {
  const [bankCode, setBankCode] = useState(account?.bankCode ?? BANKS[0].code);
  const [accountType, setAccountType] = useState<string>(account?.accountType ?? "CHECKING");
  const [accountNumber, setAccountNumber] = useState(account?.accountNumber ?? "");
  const [holderName, setHolderName] = useState(account?.holderName ?? "");
  const [holderDocument, setHolderDocument] = useState(account?.holderDocument ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const r = await saveAccountAction(
      { bankCode, accountType, accountNumber, holderName, holderDocument: holderDocument || undefined, active: account?.active ?? true },
      account?.id,
    );
    if (r.ok) onDone();
    else {
      setError(r.error);
      setBusy(false);
    }
  }

  return (
    <Card>
      <form onSubmit={submit} className="space-y-3">
        <h2 className="font-semibold">{account ? "Editar cuenta" : "Nueva cuenta"}</h2>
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
            <option value="CHECKING">Corriente</option>
            <option value="SAVINGS">Ahorros</option>
          </select>
        </label>
        <Input label="Número de cuenta" inputMode="numeric" value={accountNumber} onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, ""))} required />
        <Input label="Titular" value={holderName} onChange={(e) => setHolderName(e.target.value)} required />
        <Input label="RNC o cédula (opcional)" value={holderDocument} onChange={(e) => setHolderDocument(e.target.value)} />
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>
            Cancelar
          </Button>
          <Button type="submit" full disabled={busy}>
            {busy ? "Guardando…" : "Guardar"}
          </Button>
        </div>
      </form>
    </Card>
  );
}
