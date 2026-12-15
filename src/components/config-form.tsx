"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { updateConfigAction } from "@/app/(app)/admin/actions";
import { CONFIG_HELP, CONFIG_LABELS } from "@/lib/audit-labels";
import type { ConfigField, ConfigView } from "@/server/admin-control";
import { Button, Card, Input } from "./ui";

const GROUPS: { title: string; fields: Exclude<ConfigField, "withdrawRequiresDeposit">[] }[] = [
  { title: "Juego", fields: ["houseRtpPercent", "pvpFeePercent", "turnTimeoutSec", "disconnectTimeoutSec"] },
  { title: "Apuestas", fields: ["houseMinBet", "houseMaxBet", "pvpMinBet", "welcomeBonus"] },
  { title: "Recargas", fields: ["minDeposit", "maxDeposit", "maxPendingDeposits"] },
  { title: "Retiros", fields: ["minWithdrawal", "maxWithdrawalPerRequest", "maxWithdrawalPerDay"] },
];

export function ConfigForm({ initial }: { initial: ConfigView }) {
  const router = useRouter();
  const [saved, setSaved] = useState<ConfigView>(initial); // lo que hay guardado ahora
  const [values, setValues] = useState<ConfigView>(initial);
  const [error, setError] = useState("");
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);

  const changed = (Object.keys(values) as ConfigField[]).filter((k) => values[k] !== saved[k]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setOk(false);
    // Solo viajan los campos que cambiaron; el servidor valida rangos y coherencia.
    const patch: Record<string, number | boolean> = {};
    for (const k of changed) {
      const v = values[k];
      if (typeof v === "boolean") patch[k] = v;
      else {
        const n = Number(v.trim());
        if (v.trim() === "" || !Number.isFinite(n)) return setError(`«${CONFIG_LABELS[k]}» no es un número válido`);
        patch[k] = n;
      }
    }
    setBusy(true);
    const res = await updateConfigAction(patch);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setSaved(values);
    setOk(true);
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {GROUPS.map((g) => (
        <Card key={g.title} className="space-y-3">
          <h2 className="font-semibold">{g.title}</h2>
          {g.fields.map((k) => (
            <div key={k} className="space-y-1">
              <Input
                id={k}
                label={CONFIG_LABELS[k]}
                inputMode="decimal"
                value={values[k]}
                onChange={(e) => {
                  setOk(false);
                  setValues((v) => ({ ...v, [k]: e.target.value.replace(",", ".") }));
                }}
              />
              {CONFIG_HELP[k] && <p className="text-xs text-ivory-dim">{CONFIG_HELP[k]}</p>}
            </div>
          ))}
          {g.title === "Retiros" && (
            <label className="flex min-h-11 items-center gap-3 text-sm">
              <input
                type="checkbox"
                className="size-5 accent-gold"
                checked={values.withdrawRequiresDeposit}
                onChange={(e) => {
                  setOk(false);
                  setValues((v) => ({ ...v, withdrawRequiresDeposit: e.target.checked }));
                }}
              />
              {CONFIG_LABELS.withdrawRequiresDeposit}
            </label>
          )}
        </Card>
      ))}

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {ok && (
        <p role="status" className="text-sm text-ok">
          Configuración guardada. Ya está en uso.
        </p>
      )}
      <Button full type="submit" disabled={busy || changed.length === 0}>
        {busy ? "Guardando…" : changed.length ? `Guardar ${changed.length} cambio${changed.length === 1 ? "" : "s"}` : "Sin cambios"}
      </Button>
    </form>
  );
}
