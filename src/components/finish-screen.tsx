"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { formatMoney } from "@/lib/format";
import { playSound, vibrate } from "@/lib/sound";
import { HAND_KIND_LABELS } from "@/lib/hand-result";
import { HandSummaryBlock } from "./hand-result-sheet";
import type { RoomSnapshot } from "@/server/rooms";
import { useRoom } from "./room-provider";
import { Button } from "./ui";

/** Piezas de confeti con posiciones fijas (calculadas una vez, no al renderizar), para que cada render sea idéntico. */
const COLORS = ["#d4af37", "#f5f0e1", "#ffdf7e", "#5fcf8a"];
const PIECES = Array.from({ length: 46 }, (_, i) => {
  const r = (k: number) => (((Math.sin(i * 97.13 + k * 31.7) * 10000) % 1) + 1) % 1;
  return {
    left: r(1) * 100,
    dx: (r(2) - 0.5) * 140,
    delay: r(3) * 2,
    dur: 2.6 + r(4) * 2.2,
    rot: 360 + r(5) * 720,
    size: 6 + r(6) * 9,
    color: COLORS[i % COLORS.length],
    coin: i % 7 === 0,
  };
});

function Confetti() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {PIECES.map((p, i) =>
        p.coin ? (
          <span
            key={i}
            className="anim-confetti absolute top-0 text-2xl"
            style={{ left: `${p.left}%`, ["--dx" as string]: `${p.dx}px`, ["--rot" as string]: `${p.rot}deg`, ["--delay" as string]: `${p.delay}s`, ["--dur" as string]: `${p.dur}s` }}
          >
            🪙
          </span>
        ) : (
          <span
            key={i}
            className="anim-confetti absolute top-0 block rounded-[2px]"
            style={{
              left: `${p.left}%`,
              width: p.size,
              height: p.size * 0.6,
              background: p.color,
              ["--dx" as string]: `${p.dx}px`,
              ["--rot" as string]: `${p.rot}deg`,
              ["--delay" as string]: `${p.delay}s`,
              ["--dur" as string]: `${p.dur}s`,
            }}
          />
        ),
      )}
    </div>
  );
}

/** Número que sube desde 0 hasta `to` (como un contador de premios). Solo cambia desde animaciones del navegador. */
function CountUp({ to, ms = 1500, delay = 700 }: { to: number; ms?: number; delay?: number }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    let raf = 0;
    const start = setTimeout(() => {
      const t0 = performance.now();
      const step = (now: number) => {
        const k = Math.min(1, (now - t0) / ms);
        setV(to * (1 - Math.pow(1 - k, 3)));
        if (k < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    }, delay);
    return () => {
      clearTimeout(start);
      cancelAnimationFrame(raf);
    };
  }, [to, ms, delay]);
  return <>{formatMoney(v)}</>;
}

/** Fin de la partida: celebración si ganaste, tono más sobrio si perdiste o empataste. */
export function FinishScreen({ room }: { room: RoomSnapshot }) {
  const { clearRoom } = useRoom();
  const router = useRouter();
  const r = room.result;
  const myTeam = room.players.find((p) => p.seat === room.mySeat)?.team;
  const net = Number(r?.payouts.find((p) => p.seat === room.mySeat)?.net ?? 0);
  const bet = Number(room.bet);
  const draw = r?.kind === "DRAW";
  const won = !!r && !draw && r.winnerTeam === myTeam;
  const profit = net - bet;

  useEffect(() => {
    playSound(draw ? "tie" : won ? "win" : "lose");
    if (won) vibrate([80, 60, 80, 60, 200]);
    // solo al mostrarse la pantalla final
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const title = !r ? "Partida terminada" : draw ? "Empate" : won ? "¡Ganaste!" : "Perdiste esta vez";
  const icon = won ? "🏆" : draw ? "🤝" : "🎲";

  return (
    <div className="anim-fade-in fixed inset-0 z-40 overflow-y-auto bg-felt-950">
      <div className="anim-spotlight pointer-events-none absolute left-1/2 top-1/3 size-[120vmax] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(212,175,55,0.3)_0%,transparent_55%)]" style={{ opacity: won ? undefined : 0.25 }} />
      {won && <Confetti />}
      <div className="relative mx-auto flex min-h-full w-full max-w-md flex-col items-center justify-center gap-6 px-6 py-8 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(2rem,env(safe-area-inset-top))] text-center">
        <span className="anim-pop text-7xl" style={{ animationDelay: "200ms" }} aria-hidden>
          {icon}
        </span>
        <h1
          className={`anim-pop text-4xl font-black uppercase tracking-wide ${won ? "anim-glow text-gold" : "text-ivory"}`}
          style={{ animationDelay: "450ms" }}
        >
          {title}
        </h1>
        {r && (
          <div className="anim-pop space-y-1" style={{ animationDelay: "800ms" }}>
            {won && (
              <>
                <p className="text-sm uppercase tracking-widest text-ivory-dim">Ganancia</p>
                <p className="text-5xl font-black tabular-nums text-gold [text-shadow:0_0_20px_rgba(212,175,55,0.7)]">
                  +<CountUp to={profit} />
                </p>
                <p className="text-sm text-ivory-dim">Cobraste {formatMoney(net)}</p>
              </>
            )}
            {draw && <p className="text-lg text-ivory-dim">Se te devolvió tu apuesta de {formatMoney(bet)}.</p>}
            {!draw && !won && <p className="text-lg text-ivory-dim">Perdiste {formatMoney(bet)}. ¡La revancha es tuya!</p>}
            {r.reason === "FORFEIT" && <p className="text-xs text-ivory-dim">(por abandono o desconexión)</p>}
          </div>
        )}
        {room.view && (
          <div className="anim-pop w-full rounded-xl bg-felt-900/80 px-4 py-3 text-sm" style={{ animationDelay: "1000ms" }}>
            <p className="text-xs uppercase tracking-widest text-ivory-dim">Marcador final</p>
            <p className="mt-1 text-xl font-bold tabular-nums">
              {room.view.numPlayers === 4 ? "Nosotros" : "Tú"} {room.view.scores[room.view.myTeam]} – {room.view.scores[room.view.myTeam === 0 ? 1 : 0]}{" "}
              {room.view.numPlayers === 4 ? "Ellos" : "Rival"}
            </p>
            {room.target !== "ONE_HAND" && (
              <p className="text-xs text-ivory-dim">
                Manos ganadas: {room.view.handWins[room.view.myTeam]} – {room.view.handWins[room.view.myTeam === 0 ? 1 : 0]} · {room.view.handNumber}{" "}
                {room.view.handNumber === 1 ? "mano jugada" : "manos jugadas"}
              </p>
            )}
            {room.view.handResult && <p className="text-xs text-ivory-dim">Última mano: {HAND_KIND_LABELS[room.view.handResult.kind]}</p>}
          </div>
        )}
        {room.view?.handResult && (
          <div className="anim-pop w-full rounded-2xl border border-gold/40 bg-felt-900/80 p-4 text-left" style={{ animationDelay: "1200ms" }}>
            <p className="mb-2 text-center text-xs uppercase tracking-widest text-ivory-dim">Cómo terminó la última mano</p>
            <HandSummaryBlock room={room} view={room.view} />
          </div>
        )}
        <Button
          full
          className="anim-pop mt-2"
          style={{ animationDelay: "1500ms" }}
          onClick={() => {
            clearRoom();
            router.push("/play");
            router.refresh();
          }}
        >
          Volver al lobby
        </Button>
      </div>
    </div>
  );
}
