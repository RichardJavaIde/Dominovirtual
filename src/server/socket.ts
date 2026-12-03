/**
 * Servidor Socket.io: autenticación por token firmado, validación con Zod y ack en cada evento.
 *
 * Cliente → servidor:   room:create · room:join (team?) · room:move (creador) · room:leave · game:action
 * Servidor → cliente:   room:state (todo el estado visible) · room:closed · error:msg
 */
import type { Server as HttpServer } from "node:http";
import { Server, type Socket } from "socket.io";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { GameError, RoomManager } from "./rooms";
import { verifySocketToken } from "./socket-token";

const bonus = z.number().int().min(0).max(100);

const createSchema = z.object({
  mode: z.enum(["PVE", "PVP"]),
  format: z.enum(["ONE_V_ONE", "TWO_V_TWO"]).default("ONE_V_ONE"),
  rule: z.enum(["DRAW", "BLOCK"]),
  target: z.enum(["ONE_HAND", "BEST_OF_3", "POINTS_100", "POINTS_200"]).default("ONE_HAND"),
  bet: z.number().positive().max(1_000_000),
  bonuses: z
    .object({ openingDoubleSix: bonus.default(0), pasoCorrido: bonus.default(0), capicua: bonus.default(0) })
    .default({ openingDoubleSix: 0, pasoCorrido: 0, capicua: 0 }),
});

const team = z.union([z.literal(0), z.literal(1)]);
const joinSchema = z.object({ code: z.string().trim().min(3).max(12), team: team.optional() });
const moveSchema = z.object({ seat: z.number().int().min(0).max(3), team });

const pip = z.number().int().min(0).max(6);
const actionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("play"), tile: z.tuple([pip, pip]), side: z.enum(["left", "right"]).optional() }),
  z.object({ type: z.literal("draw") }),
  z.object({ type: z.literal("pass") }),
]);

type Ack = (res: { ok: true; [k: string]: unknown } | { ok: false; error: string }) => void;

export function attachSocketServer(httpServer: HttpServer) {
  const io = new Server(httpServer, { serveClient: false });
  const manager = new RoomManager(io);

  io.use(async (socket, next) => {
    const userId = verifySocketToken(socket.handshake.auth?.token);
    if (!userId) return next(new Error("No autenticado"));
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, name: true, email: true } });
    if (!user) return next(new Error("Usuario no encontrado"));
    socket.data.user = { id: user.id, name: user.name ?? user.email.split("@")[0] };
    next();
  });

  async function guarded(ack: Ack | undefined, fn: () => Promise<Record<string, unknown> | void>) {
    try {
      const data = (await fn()) ?? {};
      ack?.({ ok: true, ...data });
    } catch (e) {
      if (e instanceof GameError) ack?.({ ok: false, error: e.message });
      else if (e instanceof z.ZodError) ack?.({ ok: false, error: "Datos inválidos" });
      else {
        console.error("[socket]", e);
        ack?.({ ok: false, error: "Error interno" });
      }
    }
  }

  io.on("connection", (socket: Socket) => {
    const user = socket.data.user as { id: string; name: string };
    manager.attachSocket(user.id, socket.id); // reconexión automática a su sala

    socket.on("room:create", (payload: unknown, ack?: Ack) =>
      guarded(ack, () => manager.createRoom(user, createSchema.parse(payload), socket.id)),
    );
    socket.on("room:join", (payload: unknown, ack?: Ack) =>
      guarded(ack, () => {
        const p = joinSchema.parse(payload);
        return manager.joinRoom(user, p.code, socket.id, p.team);
      }),
    );
    socket.on("room:move", (payload: unknown, ack?: Ack) =>
      guarded(ack, () => {
        const p = moveSchema.parse(payload);
        return manager.moveSeat(user.id, p.seat, p.team);
      }),
    );
    socket.on("room:leave", (_payload: unknown, ack?: Ack) => guarded(ack, () => manager.leaveRoom(user.id)));
    socket.on("game:action", (payload: unknown, ack?: Ack) =>
      guarded(ack, () => manager.handleAction(user.id, actionSchema.parse(payload))),
    );
    socket.on("disconnect", () => manager.detachSocket(user.id, socket.id));
  });

  return { io, manager };
}
