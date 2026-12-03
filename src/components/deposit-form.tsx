"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { formatMoney } from "@/lib/format";
import { ACCOUNT_TYPES } from "@/lib/wallet-labels";
import { CopyButton } from "./copy-button";
import { Button, Card, Input } from "./ui";

export interface PlatformAccountView {
  id: string;
  bank: string;
  accountType: keyof typeof ACCOUNT_TYPES;
  accountNumber: string;
  holderName: string;
}
const MAX_BYTES = 5 * 1024 * 1024;

export function DepositForm({ accounts, min, max }: { accounts: PlatformAccountView[]; min: string; max: string }) {
  const router = useRouter();
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // La vista previa se crea al elegir el archivo (en el evento) y se libera al cambiarlo o salir.
  const previewRef = useRef<string | null>(null);
  useEffect(
    () => () => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    },
    [],
  );

  if (accounts.length === 0) {
    return (
      <Card>
        <p className="text-sm text-ivory-dim">Por ahora no hay cuentas disponibles para recargar. Intenta más tarde.</p>
      </Card>
    );
  }

  function pickFile(f: File | null) {
    setError("");
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = null;
    setPreview(null);
    if (f && f.size > MAX_BYTES) {
      setFile(null);
      return setError("La imagen supera los 5 MB");
    }
    if (f) {
      previewRef.current = URL.createObjectURL(f);
      setPreview(previewRef.current);
    }
    setFile(f);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (!file) return setError("Adjunta la foto del comprobante");
    setBusy(true);
    try {
      const body = new FormData();
      body.set("amount", amount);
      body.set("reference", reference);
      body.set("platformAccountId", accountId);
      body.set("proof", file);
      const r = await fetch("/api/deposits", { method: "POST", body });
      if (!r.ok) {
        const d = (await r.json().catch(() => ({}))) as { error?: string };
        throw new Error(d.error ?? "No se pudo enviar. Intenta de nuevo");
      }
      // Next conserva el estado de las pantallas que dejas (cacheComponents): se limpia el formulario antes de salir.
      setAmount("");
      setReference("");
      pickFile(null);
      setBusy(false);
      router.push("/wallet");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo enviar. Intenta de nuevo");
      setBusy(false);
    }
  }

  const selected = accounts.find((a) => a.id === accountId);
  return (
    <form onSubmit={submit} className="space-y-4">
      <Card className="space-y-3">
        <h2 className="font-semibold">1. Transfiere a una de nuestras cuentas</h2>
        <div className="space-y-2">
          {accounts.map((a) => (
            <label
              key={a.id}
              className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border p-3 ${accountId === a.id ? "border-gold bg-felt-800" : "border-felt-700"}`}
            >
              <input type="radio" name="account" className="size-5 accent-gold" checked={accountId === a.id} onChange={() => setAccountId(a.id)} />
              <span className="text-sm">
                <span className="block font-medium">
                  {a.bank} · {ACCOUNT_TYPES[a.accountType]}
                </span>
                <span className="text-ivory-dim">{a.holderName}</span>
              </span>
            </label>
          ))}
        </div>
        {selected && (
          <div className="flex items-center justify-between rounded-xl bg-felt-950 px-3">
            <span className="font-mono text-lg tracking-wider">{selected.accountNumber}</span>
            <CopyButton text={selected.accountNumber} />
          </div>
        )}
      </Card>

      <Card className="space-y-3">
        <h2 className="font-semibold">2. Cuéntanos qué transferiste</h2>
        <Input
          id="amount"
          label={`Monto transferido (${formatMoney(min)} a ${formatMoney(max)})`}
          inputMode="decimal"
          placeholder="500.00"
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(",", "."))}
          required
        />
        <Input id="reference" label="Número de referencia (opcional)" maxLength={60} value={reference} onChange={(e) => setReference(e.target.value)} />
        <div>
          <p className="mb-1 text-sm text-ivory-dim">Foto del comprobante (JPG, PNG o WebP, máx. 5 MB)</p>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
            className="block w-full text-sm text-ivory-dim file:mr-3 file:min-h-11 file:rounded-xl file:border-0 file:bg-felt-700 file:px-4 file:text-ivory"
          />
          {preview && (
            // eslint-disable-next-line @next/next/no-img-element -- vista previa local (blob:), no se puede optimizar
            <img src={preview} alt="Vista previa del comprobante" className="mt-3 max-h-64 w-full rounded-xl object-contain" />
          )}
        </div>
      </Card>

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <Button full type="submit" disabled={busy || !amount || !file}>
        {busy ? "Enviando…" : "Enviar comprobante"}
      </Button>
      <p className="text-center text-xs text-ivory-dim">Un administrador revisará tu comprobante y te acreditará los créditos. Te avisaremos aquí mismo.</p>
    </form>
  );
}
