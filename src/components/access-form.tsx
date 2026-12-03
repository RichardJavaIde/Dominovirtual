"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { setAdminAccessAction } from "@/app/(app)/admin/actions";
import { PERMISSION_INFO } from "@/lib/permission-labels";
import { Button, Card } from "./ui";

export function AccessForm({ userId, initialRole, initialPermissions, locked }: { userId: string; initialRole: "USER" | "ADMIN"; initialPermissions: string[]; locked: boolean }) {
  const router = useRouter();
  const [saved, setSaved] = useState({ role: initialRole, perms: [...initialPermissions].sort() });
  const [role, setRole] = useState(initialRole);
  const [perms, setPerms] = useState<string[]>(initialPermissions);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const current = role === "ADMIN" ? [...perms].sort() : [];
  const changed = role !== saved.role || current.join() !== (saved.role === "ADMIN" ? saved.perms : []).join();
  const toggle = (p: string) => {
    setDone(false);
    setConfirming(false);
    setPerms((prev) => (prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]));
  };

  async function confirm() {
    setBusy(true);
    setError("");
    const res = await setAdminAccessAction(userId, role, current);
    setBusy(false);
    setConfirming(false);
    if (!res.ok) return setError(res.error);
    setSaved({ role, perms: current });
    setDone(true);
    router.refresh();
  }

  const summary =
    role === "USER"
      ? "Dejará de ser administrador y perderá todos sus permisos."
      : current.length
        ? `Será administrador con: ${current.map((p) => PERMISSION_INFO[p]?.label ?? p).join(", ")}.`
        : "Será administrador pero sin ningún permiso (no podrá hacer nada todavía).";

  return (
    <Card className="space-y-3">
      <h2 className="font-semibold">Rol y permisos</h2>
      {locked && <p className="text-sm text-ivory-dim">Este eres tú: no puedes cambiar tus propios permisos. Pide a otro administrador que lo haga.</p>}
      <label className="flex min-h-11 items-center gap-3">
        <input
          type="checkbox"
          className="size-5 accent-gold"
          checked={role === "ADMIN"}
          disabled={locked || busy}
          onChange={(e) => {
            setRole(e.target.checked ? "ADMIN" : "USER");
            setDone(false);
            setConfirming(false);
          }}
        />
        <span className="font-medium">Es administrador</span>
      </label>
      {role === "ADMIN" && (
        <div className="space-y-1">
          {Object.entries(PERMISSION_INFO).map(([key, info]) => (
            <label key={key} className="flex min-h-11 items-start gap-3 py-1">
              <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-gold" checked={perms.includes(key)} disabled={locked || busy} onChange={() => toggle(key)} />
              <span className="text-sm">
                <span className="block font-medium">{info.label}</span>
                <span className="text-ivory-dim">{info.help}</span>
              </span>
            </label>
          ))}
        </div>
      )}

      {!locked && !confirming && (
        <Button full variant="secondary" disabled={!changed} onClick={() => setConfirming(true)}>
          {changed ? "Revisar cambios" : "Sin cambios"}
        </Button>
      )}
      {confirming && (
        <div className="space-y-3 rounded-xl border border-gold p-3">
          <p className="text-sm">{summary}</p>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="ghost" onClick={() => setConfirming(false)} disabled={busy}>
              Volver
            </Button>
            <Button variant={role === "USER" ? "danger" : "primary"} onClick={() => void confirm()} disabled={busy}>
              {busy ? "Guardando…" : "Confirmar"}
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
          Accesos actualizados. Rige desde ya.
        </p>
      )}
    </Card>
  );
}
