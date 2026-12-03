/**
 * Servidor único: Next.js + Socket.io en el mismo puerto.
 *   npm run dev   → desarrollo        npm start → producción (tras npm run build)
 */
import { createServer } from "node:http";
import next from "next";
import { recoverInterruptedMatches } from "@/server/ledger";
import { attachSocketServer } from "@/server/socket";

const dev = process.env.NODE_ENV !== "production";
const port = parseInt(process.env.PORT || "3000", 10);

async function main() {
  // El listener de Next debe registrarse ANTES de adjuntar Socket.io: este intercepta
  // /socket.io y delega todo lo demás en los listeners ya existentes.
  let handle: ReturnType<typeof app.getRequestHandler>;
  const httpServer = createServer((req, res) => void handle(req, res));
  const app = next({ dev, httpServer, port });
  handle = app.getRequestHandler();
  await app.prepare();

  // Partidas que quedaron a medias en un reinicio: se reembolsan antes de aceptar jugadores.
  const refunded = await recoverInterruptedMatches();
  if (refunded) console.log(`> ${refunded} partida(s) interrumpida(s) reembolsada(s)`);

  const { io, manager } = attachSocketServer(httpServer);
  httpServer.listen(port, () => console.log(`> Listo en http://localhost:${port} (${dev ? "dev" : "producción"})`));

  const stop = () => {
    manager.shutdown();
    // io.close() desconecta a todos los clientes (los websockets mantienen vivo el servidor) y cierra el HTTP.
    void io.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref(); // por si algo se queda colgado
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
