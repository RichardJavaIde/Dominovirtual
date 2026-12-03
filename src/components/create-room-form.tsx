"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { formatMoney } from "@/lib/format";
import { FORMAT_LABELS, RULE_HELP, RULE_LABELS, TARGET_HELP, TARGET_LABELS } from "@/lib/game-labels";
import { emitAck } from "@/lib/socket-emit";
import { FilterChips } from "./filters";
import { useSocket } from "./socket-provider";
import { Button, Card, Input } from "./ui";
import { useUser } from "./user-provider";

export interface RoomLimits {
  houseMin: string;
  houseMax: string;
  pvpMin: string;
  feePercent: string;
}
type Mode = "PVE" | "PVP";
type Format = "ONE_V_ONE" | "TWO_V_TWO";
type Rule = "DRAW" | "BLOCK";
type Target = "ONE_HAND" | "BEST_OF_3" | "POINTS_100" | "POINTS_200";

const opts = <T extends string>(labels: Record<string, string>, keys: T[]) => keys.map((value) => ({ value, label: labels[value] }));
const QUICK_BETS = [10, 50, 100, 500];

function Group({ title, help, children }: { title: string; help?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <p className="text-sm font-medium">{title}</p>
      {children}
      {help && <p className="text-xs text-ivory-dim">{help}</p>}
    </div>
  );
}

export function CreateRoomForm({ limits }: { limits: RoomLimits }) {
  const router = useRouter();
  const { socket } = useSocket();
  const { balance } = useUser();
  const [mode, setMode] = useState<Mode>("PVP");
  const [format, setFormat] = useState<Format>("ONE_V_ONE");
  const [rule, setRule] = useState<Rule>("BLOCK");
  const [target, setTarget] = useState<Target>("ONE_HAND");
  const [bet, setBet] = useState("");
  const [isPrivate, setPrivate] = useState(false);
  const [bonus, setBonus] = useState({ openingDoubleSix: "", pasoCorrido: "", capicua: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const pve = mode === "PVE";
  const min = Number(pve ? limits.houseMin : limits.pvpMin);
  const max = pve ? Number(limits.houseMax) : Infinity;
  const n = Number(bet);
  const fee = Number(limits.feePercent);
  // Quien gana se lleva el doble de su apuesta; en PvP se descuenta la comisión de la casa.
  const win = pve ? n * 2 : n * 2 * (1 - fee / 100);
  const valid = Number.isFinite(n) && n >= min && n <= max && n * 100 === Math.round(n * 100);
  const short = valid && n > Number(balance);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (!valid) return setError(pve ? `Contra La Casa la apuesta va de ${formatMoney(min)} a ${formatMoney(max)}` : `La apuesta mínima es ${formatMoney(min)}`);
    if (short) return setError("No tienes saldo suficiente para esa apuesta");
    const num = (v: string) => Math.max(0, Math.min(100, Math.trunc(Number(v) || 0)));
    setBusy(true);
    const res = await emitAck(socket, "room:create", {
      mode,
      format: pve ? "ONE_V_ONE" : format,
      rule,
      target,
      bet: n,
      private: !pve && isPrivate,
      bonuses: pve ? undefined : { openingDoubleSix: num(bonus.openingDoubleSix), pasoCorrido: num(bonus.pasoCorrido), capicua: num(bonus.capicua) },
    });
    setBusy(false);
    if (!res.ok) return setError(res.error);
    router.push(`/play/room?code=${encodeURIComponent(String(res.code))}`);
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Card className="space-y-4">
        <Group title="¿Contra quién?">
          <FilterChips
            label="Modo"
            options={[
              { value: "PVP" as Mode, label: "Contra jugadores" },
              { value: "PVE" as Mode, label: "Contra La Casa" },
            ]}
            value={mode}
            onChange={setMode}
          />
        </Group>
        {pve ? (
          <p className="rounded-xl bg-felt-950 p-3 text-sm text-ivory-dim">Contra La Casa se juega 1 vs 1 y empieza al instante.</p>
        ) : (
          <Group title="Formato">
            <FilterChips label="Formato" options={opts<Format>(FORMAT_LABELS, ["ONE_V_ONE", "TWO_V_TWO"])} value={format} onChange={setFormat} />
          </Group>
        )}
        <Group title="Meta" help={TARGET_HELP[target]}>
          <FilterChips label="Meta" options={opts<Target>(TARGET_LABELS, ["ONE_HAND", "BEST_OF_3", "POINTS_100", "POINTS_200"])} value={target} onChange={setTarget} />
        </Group>
        <Group title="Regla" help={RULE_HELP[rule]}>
          <FilterChips label="Regla" options={opts<Rule>(RULE_LABELS, ["BLOCK", "DRAW"])} value={rule} onChange={setRule} />
        </Group>
      </Card>

      <Card className="space-y-3">
        <Input
          id="bet"
          label={pve ? `Apuesta (${formatMoney(min)} a ${formatMoney(max)})` : `Apuesta (mínimo ${formatMoney(min)})`}
          inputMode="decimal"
          placeholder="100"
          value={bet}
          onChange={(e) => setBet(e.target.value.replace(",", "."))}
        />
        <div className="flex flex-wrap gap-2">
          {QUICK_BETS.filter((q) => q >= min && q <= max).map((q) => (
            <button key={q} type="button" onClick={() => setBet(String(q))} className="min-h-11 rounded-full border border-felt-700 px-4 text-sm text-ivory-dim active:bg-felt-800">
              {formatMoney(q)}
            </button>
          ))}
        </div>
        {valid && (
          <div className="rounded-xl bg-felt-950 p-3 text-sm">
            <p>
              Si ganas recibes <b className="text-ok">{formatMoney(win)}</b>
              {!pve && fee > 0 ? ` (ya descontada la comisión de ${fee}%)` : ""}.
            </p>
            <p className="text-ivory-dim">
              Se te apartan {formatMoney(n)} de tu saldo de {formatMoney(balance)} cuando empiece la partida.
            </p>
          </div>
        )}
        {short && <p className="text-sm text-danger">Tu saldo no alcanza para esa apuesta.</p>}
      </Card>

      {!pve && (
        <Card className="space-y-3">
          <label className="flex min-h-11 items-start gap-3">
            <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-gold" checked={isPrivate} onChange={(e) => setPrivate(e.target.checked)} />
            <span className="text-sm">
              <span className="block font-medium">Sala privada</span>
              <span className="text-ivory-dim">No aparece en la lista; solo entra quien tenga el código.</span>
            </span>
          </label>
          <details className="group">
            <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">Opciones avanzadas: puntos extra</summary>
            <div className="space-y-3 pt-2">
              <p className="text-xs text-ivory-dim">Puntos que se suman por jugadas especiales. Déjalo vacío para no usarlos (0 a 100).</p>
              <Input id="b1" label="Salir con el doble seis" inputMode="numeric" placeholder="0" value={bonus.openingDoubleSix} onChange={(e) => setBonus({ ...bonus, openingDoubleSix: e.target.value.replace(/\D/g, "") })} />
              <Input id="b2" label="Paso corrido (todos pasan)" inputMode="numeric" placeholder="0" value={bonus.pasoCorrido} onChange={(e) => setBonus({ ...bonus, pasoCorrido: e.target.value.replace(/\D/g, "") })} />
              <Input id="b3" label="Capicúa (ganar con ficha que encaja en ambos extremos)" inputMode="numeric" placeholder="0" value={bonus.capicua} onChange={(e) => setBonus({ ...bonus, capicua: e.target.value.replace(/\D/g, "") })} />
            </div>
          </details>
        </Card>
      )}

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <Button full type="submit" disabled={busy || !bet}>
        {busy ? "Creando…" : pve ? "Jugar contra La Casa" : "Crear sala"}
      </Button>
    </form>
  );
}
