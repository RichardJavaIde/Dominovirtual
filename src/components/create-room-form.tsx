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

type BonusKey = "openingDoubleSix" | "pasoCorrido" | "capicua";
const DEFAULT_BONUS = 25;
const BONUS_INFO: { key: BonusKey; title: string; help: string }[] = [
  { key: "openingDoubleSix", title: "Salir con el doble seis", help: "Quien abre la primera mano con el 6-6 recibe los puntos extra." },
  { key: "pasoCorrido", title: "Paso corrido", help: "Juegas una ficha, todos los demás pasan y te toca otra vez: ganas los puntos extra al jugar esa segunda ficha." },
  { key: "capicua", title: "Capicúa", help: "Ganas la mano (te quedas sin fichas) con una última ficha que encaja en los dos extremos de la mesa, por ejemplo extremos 2 y 3 y tu ficha 2-3." },
];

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
  const [bonus, setBonus] = useState<Record<BonusKey, { on: boolean; pts: string }>>({
    openingDoubleSix: { on: false, pts: String(DEFAULT_BONUS) },
    pasoCorrido: { on: false, pts: String(DEFAULT_BONUS) },
    capicua: { on: false, pts: String(DEFAULT_BONUS) },
  });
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
      bonuses: {
        openingDoubleSix: bonus.openingDoubleSix.on ? num(bonus.openingDoubleSix.pts) : 0,
        pasoCorrido: bonus.pasoCorrido.on ? num(bonus.pasoCorrido.pts) : 0,
        capicua: bonus.capicua.on ? num(bonus.capicua.pts) : 0,
      },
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
        </Card>
      )}

      <Card className="space-y-3">
        <details className="group">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">Puntos extra (bonos): {BONUS_INFO.filter((b) => bonus[b.key].on).length > 0 ? "activados" : "desactivados"}</summary>
          <div className="space-y-4 pt-2">
            <p className="text-xs text-ivory-dim">
              Son puntos que se suman al marcador por jugadas especiales. Por defecto están desactivados. Solo cambian quién gana si la meta es llegar a 100 o 200 puntos;
              en &quot;Una mano&quot; y &quot;Mejor de 3&quot; gana quien domina o gana más manos, y los bonos solo se muestran.
            </p>
            {BONUS_INFO.map((b) => (
              <div key={b.key} className="space-y-2">
                <label className="flex min-h-11 items-start gap-3">
                  <input
                    type="checkbox"
                    className="mt-0.5 size-5 shrink-0 accent-gold"
                    checked={bonus[b.key].on}
                    onChange={(e) => setBonus({ ...bonus, [b.key]: { ...bonus[b.key], on: e.target.checked } })}
                  />
                  <span className="text-sm">
                    <span className="block font-medium">{b.title}</span>
                    <span className="text-ivory-dim">{b.help}</span>
                  </span>
                </label>
                {bonus[b.key].on && (
                  <Input
                    id={`bonus-${b.key}`}
                    label="Puntos extra (1 a 100)"
                    inputMode="numeric"
                    value={bonus[b.key].pts}
                    onChange={(e) => setBonus({ ...bonus, [b.key]: { ...bonus[b.key], pts: e.target.value.replace(/\D/g, "") } })}
                  />
                )}
              </div>
            ))}
          </div>
        </details>
      </Card>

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
