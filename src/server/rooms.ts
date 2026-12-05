/**
 * Orquestador de salas. Une el motor (src/domino), la base de datos (ledger) y los sockets.
 *
 * - Servidor autoritativo: el estado completo vive SOLO aquí; al cliente solo llega `getPublicView`.
 * - Cada sala tiene una cola (mutex): las operaciones async no se mezclan.
 * - Temporizadores: bot, pases automáticos, siguiente mano, desconexión y caducidad de salas en espera.
 */
import { randomInt } from "node:crypto";
import type { Server } from "socket.io";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  type Action,
  type BotMode,
  type MatchConfig,
  type MatchState,
  type PublicView,
  DominoError,
  applyMatchAction,
  chooseBotAction,
  createMatch,
  decideHouseMode,
  forfeitMatch,
  getPublicView,
  getTurnInfo,
  startNextHand,
  teamOf,
  timeoutMatchHand,
} from "@/domino";
import { INTRO } from "@/lib/game-intro";
import { type SettleSummary, InsufficientFundsError, cancelMatch, getConfig, getConfigCached, lockStakes, settleMatch } from "./ledger";

const D = Prisma.Decimal;
type Decimal = Prisma.Decimal;

/** Tiempos de turno agotados seguidos (sin jugar entre medias) tras los cuales se pierde la partida. */
export const MAX_CONSECUTIVE_TIMEOUTS = 2;

/** Tiempos en ms. Se pueden acelerar en los tests con setTiming. */
export const timing = {
  botDelayMs: 900,
  passDelayMs: 700,
  nextHandDelayMs: 4000,
  /** Presentación de inicio: nadie puede jugar antes (0 en los tests). */
  introMs: INTRO.totalMs + INTRO.serverGraceMs,
  waitingTtlMs: 15 * 60_000,
  closedRoomKeepMs: 60_000,
  settleRetryMs: 2000,
};
export const setTiming = (t: Partial<typeof timing>) => Object.assign(timing, t);

/** Error con mensaje seguro para mostrar al jugador. */
export class GameError extends Error {}

/** Sala de Socket.io a la que se suscribe quien mira el lobby. */
export const LOBBY_ROOM = "lobby";

/** Una sala pública en espera, tal como se muestra en el lobby. */
export interface OpenRoom {
  code: string;
  format: string;
  rule: string;
  target: string;
  bet: string;
  creator: string;
  taken: number;
  capacity: number;
  createdAt: number;
}

export interface CreateRoomInput {
  mode: "PVE" | "PVP";
  format: "ONE_V_ONE" | "TWO_V_TWO";
  rule: "DRAW" | "BLOCK";
  target: "ONE_HAND" | "BEST_OF_3" | "POINTS_100" | "POINTS_200";
  bet: number;
  bonuses: { openingDoubleSix: number; pasoCorrido: number; capicua: number };
  /** Sala privada: no sale en el lobby, solo entra quien tenga el código (solo PvP). */
  private?: boolean;
}

interface SeatState {
  seat: number;
  userId: string | null;
  name: string;
  isHouse: boolean;
  sockets: Set<string>;
  deadline: number | null;
  timer: NodeJS.Timeout | null;
  /** Turnos agotados seguidos (se reinicia al jugar). */
  timeouts: number;
}

interface Room {
  matchId: string;
  code: string;
  mode: "PVE" | "PVP";
  format: CreateRoomInput["format"];
  config: MatchConfig;
  bet: Decimal;
  pot: Decimal;
  capacity: number;
  creatorId: string;
  isPrivate: boolean;
  createdAt: number;
  /** Hora (ms) en que caduca la sala si no se llena; null si ya no aplica. */
  expiresAt: number | null;
  /** Hora (ms) en que arranca la siguiente mano, mientras se espera entre manos. */
  nextHandAt: number | null;
  /** Hora (ms) hasta la que dura la presentación de inicio: antes no se puede jugar. */
  playableAt: number | null;
  seats: (SeatState | null)[];
  status: "WAITING" | "ACTIVE" | "FINISHED";
  match: MatchState | null;
  houseMode: BotMode | null;
  rev: number;
  autoTimer: NodeJS.Timeout | null;
  ttlTimer: NodeJS.Timeout | null;
  turnTimer: NodeJS.Timeout | null;
  turnDeadline: number | null;
  queue: Promise<unknown>;
  result: PublicResult | null;
}

export interface PublicResult {
  kind: "WINNER" | "DRAW";
  winnerTeam: number | null;
  reason: "NORMAL" | "FORFEIT";
  pot: string;
  fee: string;
  payouts: { seat: number; net: string }[];
}

export interface RoomSnapshot {
  code: string;
  mode: "PVE" | "PVP";
  format: string;
  rule: string;
  target: string;
  bet: string;
  pot: string;
  status: Room["status"];
  capacity: number;
  isPrivate: boolean;
  /** Cuándo caduca la sala en espera (ms, reloj del servidor); null si no aplica. */
  expiresAt: number | null;
  /** Cuándo arranca la siguiente mano (ms, reloj del servidor); null si no se está esperando. */
  nextHandAt: number | null;
  /** Hasta cuándo dura la presentación de inicio (ms, reloj del servidor); null si ya no aplica. */
  startsAt: number | null;
  mySeat: number;
  players: { seat: number; team: number; name: string; isHouse: boolean; isCreator: boolean; connected: boolean; disconnectDeadline: number | null }[];
  /** Hora (ms, reloj del servidor) en que vence el turno actual; null si no aplica. */
  turnDeadline: number | null;
  view: PublicView | null;
  result: PublicResult | null;
  serverTime: number;
}

function publicResult(s: SettleSummary): PublicResult {
  return {
    kind: s.kind,
    winnerTeam: s.winnerTeam,
    reason: s.reason,
    pot: s.pot.toString(),
    fee: s.fee.toString(),
    payouts: s.payouts.map((p) => ({ seat: p.seat, net: p.net.toString() })),
  };
}

export class RoomManager {
  private byCode = new Map<string, Room>();
  private byUser = new Map<string, string>();
  private lobbyTimer: NodeJS.Timeout | null = null;

  constructor(private io: Server) {}

  // ----------------------------------------------------------- utilidades

  private run<T>(room: Room, fn: () => Promise<T>): Promise<T> {
    const p = room.queue.then(fn);
    room.queue = p.catch(() => undefined);
    return p;
  }

  private seatOf(room: Room, userId: string): SeatState | null {
    return room.seats.find((s) => s?.userId === userId) ?? null;
  }

  private roomOf(userId: string): Room | null {
    const code = this.byUser.get(userId);
    return code ? (this.byCode.get(code) ?? null) : null;
  }

  private snapshot(room: Room, seat: SeatState): RoomSnapshot {
    return {
      code: room.code,
      mode: room.mode,
      format: room.format,
      rule: room.config.rule,
      target: room.config.target,
      bet: room.bet.toString(),
      pot: room.pot.toString(),
      status: room.status,
      capacity: room.capacity,
      isPrivate: room.isPrivate,
      expiresAt: room.status === "WAITING" ? room.expiresAt : null,
      nextHandAt: room.nextHandAt,
      startsAt: room.playableAt,
      mySeat: seat.seat,
      players: room.seats
        .filter((s): s is SeatState => !!s)
        .map((s) => ({
          seat: s.seat,
          team: teamOf(s.seat),
          name: s.name,
          isHouse: s.isHouse,
          isCreator: s.userId === room.creatorId,
          connected: s.isHouse || s.sockets.size > 0,
          disconnectDeadline: s.deadline,
        })),
      turnDeadline: room.turnDeadline,
      view: room.match ? getPublicView(room.match, seat.seat) : null,
      result: room.result,
      serverTime: Date.now(),
    };
  }

  /** La sala actual del usuario tal como él la ve (o null si no está en ninguna): sirve para recuperar el estado al abrir una pantalla. */
  mySnapshot(userId: string): RoomSnapshot | null {
    const room = this.roomOf(userId);
    const seat = room && this.seatOf(room, userId);
    return room && seat ? this.snapshot(room, seat) : null;
  }

  private broadcast(room: Room) {
    for (const s of room.seats) {
      if (!s?.userId) continue;
      for (const sid of s.sockets) this.io.to(sid).emit("room:state", this.snapshot(room, s));
    }
    if (room.status === "WAITING") this.lobbyChanged();
  }

  // ----------------------------------------------------------------- lobby

  /** Salas PvP públicas que esperan jugadores, las más nuevas primero. */
  listOpenRooms(): OpenRoom[] {
    return [...this.byCode.values()]
      .filter((r) => r.mode === "PVP" && r.status === "WAITING" && !r.isPrivate)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((r) => ({
        code: r.code,
        format: r.format,
        rule: r.config.rule,
        target: r.config.target,
        bet: r.bet.toString(),
        creator: r.seats.find((s) => s?.userId === r.creatorId)?.name ?? "—",
        taken: r.seats.filter((s) => s !== null).length,
        capacity: r.capacity,
        createdAt: r.createdAt,
      }));
  }

  /** Avisa a quien mira el lobby. Se agrupan los cambios muy seguidos en un solo aviso. */
  private lobbyChanged() {
    if (this.lobbyTimer) return;
    this.lobbyTimer = setTimeout(() => {
      this.lobbyTimer = null;
      this.io.to(LOBBY_ROOM).emit("lobby:rooms", this.listOpenRooms());
    }, 100);
    this.lobbyTimer.unref();
  }

  private clearTimers(room: Room) {
    if (room.autoTimer) clearTimeout(room.autoTimer);
    if (room.ttlTimer) clearTimeout(room.ttlTimer);
    if (room.turnTimer) clearTimeout(room.turnTimer);
    room.autoTimer = room.ttlTimer = room.turnTimer = null;
    room.turnDeadline = null;
    room.nextHandAt = null;
    for (const s of room.seats) {
      if (s?.timer) clearTimeout(s.timer);
      if (s) {
        s.timer = null;
        s.deadline = null;
      }
    }
  }

  private async newCode(): Promise<string> {
    for (let i = 0; i < 10; i++) {
      const code = `DOM-${randomInt(1000, 10000)}`;
      if (this.byCode.has(code)) continue;
      if (!(await prisma.match.findUnique({ where: { code }, select: { id: true } }))) return code;
    }
    throw new GameError("No se pudo generar un código, intenta de nuevo");
  }

  // --------------------------------------------------------------- crear

  async createRoom(user: { id: string; name: string }, input: CreateRoomInput, socketId: string): Promise<{ code: string }> {
    if (this.byUser.has(user.id)) throw new GameError("Ya estás en una sala");
    const cfg = await getConfig();
    const bet = new D(input.bet);
    if (!bet.equals(bet.toDecimalPlaces(2))) throw new GameError("La apuesta admite máximo 2 decimales");

    const pve = input.mode === "PVE";
    if (pve) {
      if (bet.lt(cfg.houseMinBet) || bet.gt(cfg.houseMaxBet)) {
        throw new GameError(`Contra La Casa la apuesta debe estar entre ${cfg.houseMinBet} y ${cfg.houseMaxBet}`);
      }
    } else if (bet.lt(cfg.pvpMinBet)) {
      throw new GameError(`La apuesta mínima es ${cfg.pvpMinBet}`);
    }
    const dbUser = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { balance: true } });
    if (dbUser.balance.lt(bet)) throw new GameError("Saldo insuficiente");

    // PvE: siempre 1 vs 1 y sin bonos; la meta sí se elige.
    const format = pve ? "ONE_V_ONE" : input.format;
    const target = input.target; // también contra La Casa se puede elegir la meta (mejor de 3, 100 o 200 puntos)
    const bonuses = pve ? { openingDoubleSix: 0, pasoCorrido: 0, capicua: 0 } : input.bonuses;
    const numPlayers = format === "TWO_V_TWO" ? 4 : 2;
    const code = await this.newCode();

    const match = await prisma.match.create({
      data: {
        code,
        mode: input.mode,
        format,
        rule: input.rule,
        target,
        rulesConfig: bonuses,
        betAmount: bet,
        createdById: user.id,
        players: {
          create: [
            { userId: user.id, seat: 0, team: 0 },
            ...(pve ? [{ userId: null, isHouse: true, seat: 1, team: 1 }] : []),
          ],
        },
      },
    });

    const room: Room = {
      matchId: match.id,
      code,
      mode: input.mode,
      format,
      config: { numPlayers, rule: input.rule, target, bonuses },
      bet,
      pot: new D(0),
      capacity: pve ? 2 : numPlayers,
      creatorId: user.id,
      isPrivate: !pve && !!input.private,
      createdAt: Date.now(),
      expiresAt: null,
      nextHandAt: null,
      playableAt: null,
      seats: Array.from({ length: numPlayers }, () => null),
      status: "WAITING",
      match: null,
      houseMode: null,
      rev: 0,
      autoTimer: null,
      ttlTimer: null,
      turnTimer: null,
      turnDeadline: null,
      queue: Promise.resolve(),
      result: null,
    };
    room.seats[0] = this.newSeat(0, user.id, user.name, socketId);
    if (pve) room.seats[1] = { ...this.newSeat(1, null, "La Casa", ""), isHouse: true, sockets: new Set() };
    this.byCode.set(code, room);
    this.byUser.set(user.id, code);

    if (pve) await this.run(room, () => this.startMatch(room));
    else {
      room.ttlTimer = setTimeout(() => void this.expireWaiting(room), timing.waitingTtlMs);
      room.expiresAt = Date.now() + timing.waitingTtlMs;
      this.broadcast(room);
    }
    return { code };
  }

  private newSeat(seat: number, userId: string | null, name: string, socketId: string): SeatState {
    return { seat, userId, name, isHouse: false, sockets: new Set(socketId ? [socketId] : []), deadline: null, timer: null, timeouts: 0 };
  }

  // --------------------------------------------------------------- unirse

  async joinRoom(user: { id: string; name: string }, rawCode: string, socketId: string, team?: 0 | 1): Promise<{ code: string }> {
    const existing = this.roomOf(user.id);
    if (existing) {
      if (existing.code === rawCode.toUpperCase()) return { code: existing.code };
      throw new GameError("Ya estás en otra sala");
    }
    const room = this.byCode.get(rawCode.trim().toUpperCase());
    if (!room || room.status !== "WAITING" || room.mode !== "PVP") throw new GameError("Sala no encontrada o ya iniciada");

    await this.run(room, async () => {
      if (room.status !== "WAITING") throw new GameError("La sala ya inició");
      const free = room.seats.findIndex((s, i) => s === null && (team === undefined || teamOf(i) === team));
      if (free < 0) throw new GameError(team === undefined ? "La sala está llena" : "Ese equipo está lleno");
      const dbUser = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { balance: true } });
      if (dbUser.balance.lt(room.bet)) throw new GameError("Saldo insuficiente para esta apuesta");

      await prisma.matchPlayer.create({ data: { matchId: room.matchId, userId: user.id, seat: free, team: teamOf(free) } });
      room.seats[free] = this.newSeat(free, user.id, user.name, socketId);
      this.byUser.set(user.id, room.code);
      this.broadcast(room);
      if (room.seats.every((s) => s !== null)) await this.startMatch(room);
    });
    return { code: room.code };
  }

  // ---------------------------------------------------------------- iniciar

  /** Bloquea apuestas (BET_LOCK) y reparte. Si alguien no tiene saldo, se le expulsa y se sigue esperando. */
  private async startMatch(room: Room) {
    const humans = room.seats.filter((s): s is SeatState => !!s && !s.isHouse && !!s.userId);
    const pot = room.bet.mul(room.mode === "PVE" ? humans.length + 1 : humans.length);
    try {
      await lockStakes({ matchId: room.matchId, bet: room.bet, userIds: humans.map((h) => h.userId!), pot });
    } catch (e) {
      if (e instanceof InsufficientFundsError) {
        const seat = this.seatOf(room, e.userId);
        if (room.mode === "PVE" || seat?.userId === room.creatorId) {
          await this.closeRoom(room, "Saldo insuficiente");
          throw new GameError("Saldo insuficiente");
        }
        if (seat) {
          await prisma.matchPlayer.deleteMany({ where: { matchId: room.matchId, userId: e.userId } });
          this.notify(seat, "room:closed", { reason: "Saldo insuficiente" });
          room.seats[seat.seat] = null;
          this.byUser.delete(e.userId);
          this.broadcast(room);
        }
        return;
      }
      throw e;
    }

    if (room.ttlTimer) clearTimeout(room.ttlTimer);
    room.ttlTimer = null;
    room.expiresAt = null;
    room.pot = pot;
    room.status = "ACTIVE";
    this.lobbyChanged(); // ya no admite más jugadores: sale de la lista
    if (room.mode === "PVE") room.houseMode = await this.pickHouseMode();
    room.match = createMatch(room.config);
    room.playableAt = timing.introMs > 0 ? Date.now() + timing.introMs : null;
    room.rev++;
    await this.afterChange(room);
  }

  /** Decide cómo juega La Casa según el RTP configurado y el historial reciente. */
  private async pickHouseMode(): Promise<BotMode> {
    const cfg = await getConfig();
    const rows = await prisma.match.findMany({
      where: { mode: "PVE", status: "FINISHED", result: "WINNER", houseWon: { not: null } },
      orderBy: { finishedAt: "desc" },
      take: 50,
      select: { houseWon: true },
    });
    const recent = rows.map((r) => !r.houseWon).reverse(); // true = ganó el jugador (viejo → nuevo)
    return decideHouseMode({ rtpPercent: Number(cfg.houseRtpPercent), recent });
  }

  // ------------------------------------------------------------- jugadas

  async handleAction(userId: string, raw: { type: "play" | "draw" | "pass"; tile?: [number, number]; side?: "left" | "right" }) {
    const room = this.roomOf(userId);
    if (!room) throw new GameError("No estás en una sala");
    await this.run(room, async () => {
      const seat = this.seatOf(room, userId);
      if (!seat || room.status !== "ACTIVE" || !room.match || room.match.status !== "playing") {
        throw new GameError("La partida no está en juego");
      }
      if (room.playableAt && Date.now() < room.playableAt) throw new GameError("La partida empieza en un momento…");
      let action: Action;
      if (raw.type === "play") {
        if (!raw.tile) throw new GameError("Falta la ficha");
        action = { type: "play", seat: seat.seat, tile: raw.tile, side: raw.side };
      } else action = { type: raw.type, seat: seat.seat };
      try {
        await this.apply(room, action);
        seat.timeouts = 0;
      } catch (e) {
        if (e instanceof DominoError) throw new GameError(e.message);
        throw e;
      }
    });
  }

  private async apply(room: Room, action: Action) {
    room.match = applyMatchAction(room.match!, action);
    room.rev++;
    await this.afterChange(room);
  }

  /** Tras cualquier cambio de estado: liquidar, programar la siguiente mano/bot/temporizador y avisar. */
  private async afterChange(room: Room) {
    const m = room.match!;
    if (m.status === "finished") return this.finalize(room);
    if (m.status === "between_hands") {
      this.clearAuto(room);
      const rev = room.rev;
      room.nextHandAt = Date.now() + timing.nextHandDelayMs;
      room.autoTimer = setTimeout(
        () =>
          void this.run(room, async () => {
            if (room.rev !== rev || !room.match || room.status !== "ACTIVE") return;
            room.match = startNextHand(room.match);
            room.rev++;
            await this.afterChange(room);
          }).catch((e) => console.error("[rooms] nextHand", e)),
        timing.nextHandDelayMs,
      );
    } else {
      await this.scheduleAuto(room);
    }
    this.broadcast(room);
  }

  private clearAuto(room: Room) {
    if (room.autoTimer) clearTimeout(room.autoTimer);
    if (room.turnTimer) clearTimeout(room.turnTimer);
    room.autoTimer = room.turnTimer = null;
    room.turnDeadline = null;
    room.nextHandAt = null;
  }

  /** Programa la jugada del bot, el pase automático o el temporizador de turno del humano. */
  private async scheduleAuto(room: Room) {
    this.clearAuto(room);
    const m = room.match;
    if (!m || m.status !== "playing" || room.status !== "ACTIVE") return;
    const turn = m.hand.turn;
    const seat = room.seats[turn];
    const info = getTurnInfo(m.hand);
    const rev = room.rev;

    // Presentación de inicio: ni el bot, ni el pase automático ni el reloj de turno arrancan hasta que termine.
    const wait = room.playableAt ? room.playableAt - Date.now() : 0;
    if (wait > 0) {
      room.autoTimer = setTimeout(
        () =>
          void this.run(room, async () => {
            if (room.rev !== rev || room.status !== "ACTIVE") return;
            await this.scheduleAuto(room);
          }).catch((e) => console.error("[rooms] intro", e)),
        wait,
      );
      return;
    }

    if (!seat?.isHouse && !info.mustPass) return this.armTurnTimer(room, turn, rev);

    const delay = seat?.isHouse ? timing.botDelayMs : timing.passDelayMs;
    const pick = (): Action =>
      seat?.isHouse ? chooseBotAction(room.match!.hand, turn, room.houseMode ?? "WIN") : { type: "pass", seat: turn };
    room.autoTimer = setTimeout(
      () =>
        void this.run(room, async () => {
          if (room.rev !== rev || room.status !== "ACTIVE" || room.match?.status !== "playing") return;
          await this.apply(room, pick());
        }).catch((e) => console.error("[rooms] auto", e)),
      delay,
    );
  }

  /** Cuenta atrás del turno (SystemConfig.turnTimeoutSec; 0 = desactivado). */
  private async armTurnTimer(room: Room, turn: number, rev: number) {
    const secs = (await getConfigCached()).turnTimeoutSec;
    if (secs <= 0 || room.rev !== rev) return;
    room.turnDeadline = Date.now() + secs * 1000;
    room.turnTimer = setTimeout(
      () => void this.run(room, () => this.onTurnTimeout(room, turn, rev)).catch((e) => console.error("[rooms] turn", e)),
      secs * 1000,
    );
  }

  /** Se acabó el tiempo: pierde la mano. Con turnos agotados seguidos, pierde la partida. */
  private async onTurnTimeout(room: Room, turn: number, rev: number) {
    if (room.rev !== rev || room.status !== "ACTIVE" || room.match?.status !== "playing") return;
    const seat = room.seats[turn];
    if (!seat) return;
    seat.timeouts++;
    if (seat.timeouts >= MAX_CONSECUTIVE_TIMEOUTS) {
      room.match = forfeitMatch(room.match, teamOf(turn));
      room.rev++;
      return this.finalize(room, turn);
    }
    room.match = timeoutMatchHand(room.match, turn);
    room.rev++;
    await this.afterChange(room);
  }

  // ---------------------------------------------------------- liquidación

  private async finalize(room: Room, forfeitSeat?: number) {
    const m = room.match!;
    const o = m.outcome!;
    this.clearTimers(room);
    for (let attempt = 1; ; attempt++) {
      try {
        const summary = await settleMatch({
          matchId: room.matchId,
          kind: o.kind,
          winnerTeam: o.winnerTeam,
          reason: o.reason,
          forfeitSeat,
        });
        room.result = summary ? publicResult(summary) : room.result;
        break;
      } catch (e) {
        console.error(`[rooms] settle falló (intento ${attempt})`, e);
        if (attempt >= 3) {
          // El Match sigue ACTIVE en la BD: al reiniciar el servidor se reembolsa.
          this.broadcastError(room, "Error al liquidar. Tus créditos están protegidos.");
          return;
        }
        await new Promise((r) => setTimeout(r, timing.settleRetryMs));
      }
    }
    room.status = "FINISHED";
    room.rev++;
    this.broadcast(room);
    for (const s of room.seats) if (s?.userId) this.byUser.delete(s.userId);
    setTimeout(() => this.byCode.delete(room.code), timing.closedRoomKeepMs).unref?.();
  }

  private async closeRoom(room: Room, reason: string) {
    this.clearTimers(room);
    await cancelMatch(room.matchId, reason);
    room.status = "FINISHED";
    for (const s of room.seats) {
      if (!s?.userId) continue;
      this.notify(s, "room:closed", { reason });
      this.byUser.delete(s.userId);
    }
    this.byCode.delete(room.code);
    this.lobbyChanged();
  }

  private async expireWaiting(room: Room) {
    await this.run(room, async () => {
      if (room.status === "WAITING") await this.closeRoom(room, "La sala expiró sin completarse");
    }).catch((e) => console.error("[rooms] expire", e));
  }

  private notify(seat: SeatState, event: string, payload: unknown) {
    for (const sid of seat.sockets) this.io.to(sid).emit(event, payload);
  }

  private broadcastError(room: Room, message: string) {
    for (const s of room.seats) if (s) this.notify(s, "error:msg", { message });
  }

  // ------------------------------------------------- conexión / desconexión

  /** Un socket se conectó: si el usuario está en una sala, se reincorpora y se cancela su cuenta atrás. */
  attachSocket(userId: string, socketId: string) {
    const room = this.roomOf(userId);
    const seat = room && this.seatOf(room, userId);
    if (!room || !seat) return;
    seat.sockets.add(socketId);
    if (seat.timer) clearTimeout(seat.timer);
    seat.timer = null;
    seat.deadline = null;
    this.broadcast(room);
  }

  detachSocket(userId: string, socketId: string) {
    const room = this.roomOf(userId);
    const seat = room && this.seatOf(room, userId);
    if (!room || !seat) return;
    seat.sockets.delete(socketId);
    if (seat.sockets.size === 0 && room.status === "ACTIVE") void this.startDisconnectTimer(room, seat);
    this.broadcast(room);
  }

  /** Cuenta atrás (SystemConfig.disconnectTimeoutSec). Si vence, pierde la partida. */
  private async startDisconnectTimer(room: Room, seat: SeatState) {
    if (seat.timer) return;
    const cfg = await getConfig();
    if (seat.timer || seat.sockets.size > 0 || room.status !== "ACTIVE") return;
    seat.deadline = Date.now() + cfg.disconnectTimeoutSec * 1000;
    seat.timer = setTimeout(
      () =>
        void this.run(room, async () => {
          if (room.status !== "ACTIVE" || !room.match || room.match.status === "finished" || seat.sockets.size > 0) return;
          room.match = forfeitMatch(room.match, teamOf(seat.seat));
          room.rev++;
          await this.finalize(room, seat.seat);
        }).catch((e) => console.error("[rooms] forfeit", e)),
      cfg.disconnectTimeoutSec * 1000,
    );
    this.broadcast(room);
  }

  /** El creador mueve a un jugador (o a sí mismo) al otro equipo mientras la sala espera. */
  async moveSeat(userId: string, fromSeat: number, team: 0 | 1) {
    const room = this.roomOf(userId);
    if (!room) throw new GameError("No estás en una sala");
    await this.run(room, async () => {
      if (room.creatorId !== userId) throw new GameError("Solo el creador puede cambiar los equipos");
      if (room.status !== "WAITING" || room.mode !== "PVP") throw new GameError("La sala ya no admite cambios");
      const who = room.seats[fromSeat];
      if (!who) throw new GameError("No hay jugador en ese asiento");
      if (teamOf(fromSeat) === team) throw new GameError("Ya está en ese equipo");
      const to = room.seats.findIndex((s, i) => s === null && teamOf(i) === team);
      if (to < 0) throw new GameError("Ese equipo está lleno");
      await prisma.matchPlayer.updateMany({ where: { matchId: room.matchId, seat: fromSeat }, data: { seat: to, team } });
      room.seats[to] = who;
      room.seats[fromSeat] = null;
      who.seat = to;
      this.broadcast(room);
    });
  }

  /**
   * Salir de la sala. En espera: te vas (si eres el creador, se cancela la sala).
   * En partida: cuenta como abandono → corre el mismo temporizador que una desconexión.
   */
  async leaveRoom(userId: string) {
    const room = this.roomOf(userId);
    const seat = room && this.seatOf(room, userId);
    if (!room || !seat) return;
    await this.run(room, async () => {
      if (room.status === "WAITING") {
        if (userId === room.creatorId) return this.closeRoom(room, "El creador cerró la sala");
        await prisma.matchPlayer.deleteMany({ where: { matchId: room.matchId, userId } });
        this.notify(seat, "room:closed", { reason: "Saliste de la sala" });
        room.seats[seat.seat] = null;
        this.byUser.delete(userId);
        this.broadcast(room);
      } else if (room.status === "ACTIVE") {
        seat.sockets.clear();
        await this.startDisconnectTimer(room, seat);
        this.broadcast(room);
      }
    });
  }

  /** Para tests y apagado ordenado. */
  shutdown() {
    if (this.lobbyTimer) clearTimeout(this.lobbyTimer);
    this.lobbyTimer = null;
    for (const room of this.byCode.values()) this.clearTimers(room);
    this.byCode.clear();
    this.byUser.clear();
  }
}
