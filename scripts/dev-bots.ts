/**
 * SOLO DESARROLLO. Mete bots en una sala tuya para probar 2 vs 2 sin más personas.
 *   1) Crea tú la sala (2 vs 2) desde la app y copia el código.
 *   2) npx tsx scripts/dev-bots.ts CODIGO [cantidad=3] [url=http://localhost:3000]
 * Los bots entran (el primero como tu compañero, los demás del equipo rival) y juegan solos.
 * Se detienen con Ctrl+C. Les da créditos de prueba si no tienen.
 */
import "dotenv/config";
import { io } from "socket.io-client";
import { prisma } from "@/lib/prisma";
import { signSocketToken } from "@/server/socket-token";

type View = { isMyTurn: boolean; moves: { tile: [number, number]; side: "left" | "right" }[]; canDraw: boolean; mustPass: boolean; status: string };
type State = { status: string; view: View | null };

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("No se puede usar en producción");
  const [codeArg, countArg, urlArg] = process.argv.slice(2);
  if (!codeArg) throw new Error("Uso: npx tsx scripts/dev-bots.ts CODIGO [cantidad=3] [url]");
  const code = codeArg.toUpperCase();
  const count = Math.min(Math.max(Number(countArg ?? 3), 1), 3);
  const url = urlArg ?? "http://localhost:3000";

  for (let i = 1; i <= count; i++) {
    const email = `bot${i}@dev.local`;
    const user = await prisma.user.upsert({
      where: { email },
      update: {},
      create: { email, name: `Bot ${i}`, balance: 1000 },
    });
    if (Number(user.balance) < 200) await prisma.user.update({ where: { id: user.id }, data: { balance: 1000 } });

    const socket = io(url, { auth: { token: signSocketToken(user.id, 300) }, reconnection: true });
    // equipo 0 = el tuyo (1 bot de compañero); equipo 1 = rival
    const team = i === 1 ? 0 : 1;
    socket.on("connect", () => {
      socket.emit("room:join", { code, team }, (r: { ok: boolean; error?: string }) =>
        console.log(`Bot ${i}: ${r.ok ? `dentro de ${code} (equipo ${team})` : `no pudo entrar: ${r.error}`}`),
      );
    });
    socket.on("connect_error", (e) => console.error(`Bot ${i}: ${e.message}`));
    let busy = false;
    socket.on("room:state", (s: State) => {
      const v = s.view;
      if (s.status !== "ACTIVE" || !v || v.status !== "playing" || !v.isMyTurn || busy) return;
      busy = true;
      const action = v.moves.length
        ? { type: "play", tile: v.moves[0].tile, side: v.moves[0].side }
        : v.canDraw
          ? { type: "draw" }
          : { type: "pass" };
      // pequeña pausa para que se vea jugar como a una persona
      setTimeout(() => socket.emit("game:action", action, () => (busy = false)), 700 + Math.random() * 900);
    });
    socket.on("room:closed", () => console.log(`Bot ${i}: la sala se cerró`));
  }
  console.log("Bots listos. Ctrl+C para salir.");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
