/**
 * Integración E2E: servidor Socket.io real + clientes reales + base de datos real.
 * Se ejecuta solo con:  npm run test:int   (crea usuarios temporales y los borra al terminar)
 */
import "dotenv/config";
import { createServer, type Server as HttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { io as connectClient, type Socket } from "socket.io-client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { attachSocketServer } from "./socket";
import { resetConfigCache } from "./ledger";
import { setTiming, type OpenRoom, type RoomManager, type RoomSnapshot } from "./rooms";
import { signSocketToken } from "./socket-token";

const D = (x: string | number) => new Prisma.Decimal(x);
const RUN = !!process.env.RUN_DB_TESTS;

type Ack = { ok: boolean; error?: string; code?: string };

class TestPlayer {
  state: RoomSnapshot | null = null;
  socket: Socket;
  closed: string | null = null;
  private waiters: (() => void)[] = [];

  constructor(public userId: string, port: number, public autoplay = true) {
    this.socket = connectClient(`http://localhost:${port}`, {
      auth: { token: signSocketToken(userId) },
      transports: ["websocket"],
      forceNew: true,
    });
    this.socket.on("room:state", (st: RoomSnapshot) => {
      this.state = st;
      this.waiters.forEach((w) => w());
      if (this.autoplay) this.act(st);
    });
    this.socket.on("room:closed", (p: { reason: string }) => (this.closed = p.reason));
  }

  private act(st: RoomSnapshot) {
    const v = st.view;
    if (!v || !v.isMyTurn || v.handStatus !== "playing" || st.status !== "ACTIVE") return;
    if (v.canDraw) this.socket.emit("game:action", { type: "draw" });
    else if (v.moves.length) {
      const m = v.moves[0];
      this.socket.emit("game:action", { type: "play", tile: m.tile, side: m.side });
    }
  }

  emit(event: string, payload?: unknown): Promise<Ack> {
    return new Promise((resolve) => this.socket.emit(event, payload, resolve));
  }

  waitFor(pred: (s: RoomSnapshot) => boolean, ms = 40_000): Promise<RoomSnapshot> {
    return new Promise((resolve, reject) => {
      const check = () => {
        if (this.state && pred(this.state)) {
          this.waiters = this.waiters.filter((w) => w !== check);
          clearTimeout(t);
          resolve(this.state);
        }
      };
      const t = setTimeout(() => reject(new Error("timeout esperando estado")), ms);
      this.waiters.push(check);
      check();
    });
  }

  waitFinished = (ms = 40_000) => this.waitFor((s) => s.status === "FINISHED", ms);
}

describe.skipIf(!RUN)("E2E sockets + créditos (BD real)", () => {
  let httpServer: HttpServer;
  let manager: RoomManager;
  let ioServer: ReturnType<typeof attachSocketServer>["io"];
  let port: number;
  const userIds: string[] = [];
  const players: TestPlayer[] = [];
  let originalConfig: Awaited<ReturnType<typeof prisma.systemConfig.findUniqueOrThrow>>;

  const tag = `e2e-${Date.now()}`;
  async function makeUser(balance = 20) {
    const u = await prisma.user.create({ data: { email: `${tag}-${userIds.length}@test.local`, name: `Tester${userIds.length}`, balance } });
    userIds.push(u.id);
    return u.id;
  }
  const player = (userId: string, autoplay = true) => {
    const p = new TestPlayer(userId, port, autoplay);
    players.push(p);
    return p;
  };
  const balance = async (id: string) => (await prisma.user.findUniqueOrThrow({ where: { id } })).balance;

  beforeAll(async () => {
    setTiming({ botDelayMs: 3, passDelayMs: 3, nextHandDelayMs: 3, settleRetryMs: 50, introMs: 0 });
    originalConfig = await prisma.systemConfig.findUniqueOrThrow({ where: { id: 1 } });
    // Valores conocidos para los cálculos del test
    await prisma.systemConfig.update({
      where: { id: 1 },
      data: { pvpFeePercent: 2, houseMinBet: 1, houseMaxBet: 10, disconnectTimeoutSec: 1, houseRtpPercent: 40, turnTimeoutSec: 0, pvpMinBet: 2 },
    });
    resetConfigCache();
    httpServer = createServer();
    const s = attachSocketServer(httpServer);
    manager = s.manager;
    ioServer = s.io;
    await new Promise<void>((r) => httpServer.listen(0, r));
    port = (httpServer.address() as AddressInfo).port;
  }, 30_000);

  afterAll(async () => {
    players.forEach((p) => p.socket.close());
    manager?.shutdown();
    ioServer?.close();
    await new Promise((r) => httpServer?.close(r));
    if (userIds.length) {
      await prisma.transaction.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.match.deleteMany({ where: { createdById: { in: userIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    if (originalConfig) {
      const { id, updatedAt, ...rest } = originalConfig;
      void updatedAt;
      await prisma.systemConfig.update({ where: { id }, data: rest });
    }
    await prisma.$disconnect();
  }, 30_000);

  it("rechaza conexiones sin token válido", async () => {
    const bad = connectClient(`http://localhost:${port}`, { auth: { token: "falso.token" }, transports: ["websocket"], forceNew: true });
    const err = await new Promise<Error>((r) => bad.on("connect_error", r));
    expect(err.message).toBe("No autenticado");
    bad.close();
  });

  it("PvE: valida límites y saldo, y liquida una partida completa", async () => {
    const uid = await makeUser(20);
    const p = player(uid);
    expect((await p.emit("room:create", { mode: "PVE", rule: "DRAW", bet: 50 })).ok).toBe(false); // sobre el máximo
    expect((await p.emit("room:create", { mode: "PVE", rule: "DRAW", bet: 0.5 })).ok).toBe(false); // bajo el mínimo
    expect((await p.emit("room:create", { mode: "PVE", rule: "DRAW", bet: -3 })).ok).toBe(false); // inválido

    const res = await p.emit("room:create", { mode: "PVE", rule: "DRAW", bet: 2 });
    expect(res.ok).toBe(true);
    const final = await p.waitFinished();
    expect(final.view!.numPlayers).toBe(2);
    expect(final.view!.boneyardCount).toBeGreaterThanOrEqual(0);

    const txs = await prisma.transaction.findMany({ where: { userId: uid }, orderBy: { createdAt: "asc" } });
    expect(txs[0].type).toBe("BET_LOCK");
    expect(txs[0].amount.toString()).toBe("-2");
    const bal = await balance(uid);
    const r = final.result!;
    if (r.kind === "DRAW") expect(bal.toString()).toBe("20");
    else if (r.winnerTeam === 0) expect(bal.toString()).toBe("22"); // 20 - 2 + 4
    else expect(bal.toString()).toBe("18");
    // el último balanceAfter coincide con el saldo real
    expect(txs[txs.length - 1].balanceAfter.equals(bal)).toBe(true);
    const match = await prisma.match.findUniqueOrThrow({ where: { code: final.code } });
    expect(match.status).toBe("FINISHED");
    expect(match.feeAmount.toString()).toBe("0"); // sin comisión en PvE
    // el usuario puede crear otra sala: quedó libre
    expect((await p.emit("room:create", { mode: "PVE", rule: "BLOCK", bet: 1 })).ok).toBe(true);
    await p.waitFinished();
  }, 60_000);

  it("PvE con meta larga: se puede elegir la meta contra La Casa y la partida se liquida una sola vez", async () => {
    const uid = await makeUser(20);
    const p = player(uid);
    const seen: RoomSnapshot[] = []; // todos los estados que recibe el jugador, para revisar lo que pasa entre manos
    p.socket.on("room:state", (s: RoomSnapshot) => seen.push(s));
    const created = await p.emit("room:create", { mode: "PVE", rule: "BLOCK", bet: 2, target: "BEST_OF_3" });
    expect(created.ok).toBe(true);
    const started = await p.waitFor((s) => s.status === "ACTIVE" || s.status === "FINISHED");
    expect(started.target).toBe("BEST_OF_3"); // ya no se fuerza "una mano"
    expect(started.format).toBe("ONE_V_ONE"); // contra La Casa sigue siendo 1 vs 1

    const done = await p.waitFinished();
    expect(done.result!.kind === "DRAW" || done.result!.winnerTeam !== null).toBe(true);
    const bal = (await balance(uid)).toString();
    expect(["18", "20", "22"]).toContain(bal); // perdió 2, empató o ganó el bote de 4
    expect(await prisma.transaction.count({ where: { userId: uid, type: { in: ["BET_WIN", "BET_REFUND"] } } })).toBeLessThanOrEqual(1);

    // Entre manos el servidor manda el resultado de la mano y cuándo arranca la siguiente; jugando, no hay cuenta atrás.
    const between = seen.filter((s) => s.view?.status === "between_hands");
    expect(between.length).toBeGreaterThan(0); // a mejor de 3 siempre hay al menos una pausa
    for (const s of between) {
      expect(typeof s.nextHandAt).toBe("number");
      expect(s.view!.handResult).not.toBeNull();
    }
    expect(seen.filter((s) => s.view?.status === "playing").every((s) => s.nextHandAt === null)).toBe(true);
  }, 90_000);

  it("presentación de inicio: nadie puede jugar hasta que termine, ni el bot", async () => {
    setTiming({ introMs: 1200 });
    try {
      const uid = await makeUser(20);
      const p = player(uid);
      const created = await p.emit("room:create", { mode: "PVE", rule: "BLOCK", bet: 2, target: "ONE_HAND" });
      expect(created.ok).toBe(true);
      const s = await p.waitFor((x) => x.status === "ACTIVE");
      expect(s.startsAt).toBeGreaterThan(s.serverTime); // todavía en presentación
      const early = await p.emit("game:action", { type: "pass" });
      expect(early.ok).toBe(false);
      expect(String((early as { error?: string }).error)).toContain("empieza");
      expect(s.view!.board).toHaveLength(0); // ni el bot jugó antes de tiempo
      await new Promise((r) => setTimeout(r, 1500));
      const after = await p.emit("room:sync");
      expect(after.ok).toBe(true);
    } finally {
      setTiming({ introMs: 0 });
    }
  }, 30_000);

  it("PvP 1v1: bloquea, paga el pozo con 2% de comisión o devuelve en empate", async () => {
    const [a, b] = [await makeUser(20), await makeUser(20)];
    const pa = player(a);
    const pb = player(b);
    expect((await pb.emit("room:join", { code: "DOM-0000" })).ok).toBe(false);

    const created = await pa.emit("room:create", { mode: "PVP", rule: "BLOCK", bet: 5, target: "ONE_HAND" });
    expect(created.ok).toBe(true);
    expect(created.code).toMatch(/^DOM-\d{4}$/);
    expect((await pa.emit("room:create", { mode: "PVP", rule: "BLOCK", bet: 5 })).ok).toBe(false); // ya está en una sala
    expect((await pb.emit("room:join", { code: created.code })).ok).toBe(true);

    const fa = await pa.waitFinished();
    await pb.waitFinished();
    const [balA, balB] = [await balance(a), await balance(b)];
    const r = fa.result!;
    const fees = await prisma.transaction.findMany({ where: { type: "HOUSE_FEE", userId: { in: [a, b] } } });

    if (r.kind === "DRAW") {
      expect([balA.toString(), balB.toString()]).toEqual(["20", "20"]);
      expect(fees).toHaveLength(0);
      expect(await prisma.transaction.count({ where: { type: "BET_REFUND", userId: { in: [a, b] } } })).toBe(2);
    } else {
      const [win, lose] = r.winnerTeam === 0 ? [balA, balB] : [balB, balA];
      expect(win.toString()).toBe("24.8"); // 20 - 5 + 10 - 0.20
      expect(lose.toString()).toBe("15");
      expect(fees.reduce((s, t) => s.plus(t.amount), D(0)).toString()).toBe("-0.2");
      expect(r.fee).toBe("0.2");
    }
    // conservación: lo que sale de los jugadores = comisión
    const total = balA.plus(balB);
    expect(D(40).minus(total).toString()).toBe(r.kind === "DRAW" ? "0" : "0.2");
  }, 60_000);

  it("PvP 2v2: cuatro jugadores, el pozo se reparte entre los dos ganadores", async () => {
    const ids = [await makeUser(20), await makeUser(20), await makeUser(20), await makeUser(20)];
    const ps = ids.map((id) => player(id));
    const created = await ps[0].emit("room:create", { mode: "PVP", format: "TWO_V_TWO", rule: "BLOCK", bet: 2, target: "ONE_HAND" });
    expect(created.ok).toBe(true);
    for (const p of ps.slice(1)) expect((await p.emit("room:join", { code: created.code })).ok).toBe(true);
    const final = await ps[0].waitFinished();
    expect(final.view!.numPlayers).toBe(4);
    const bals = await Promise.all(ids.map(balance));
    const r = final.result!;
    const total = bals.reduce((s, x) => s.plus(x), D(0));
    if (r.kind === "DRAW") expect(total.toString()).toBe("80");
    else {
      expect(r.fee).toBe("0.16"); // 2% de 8
      expect(total.toString()).toBe("79.84");
      // seats 0/2 = equipo 0 ; 1/3 = equipo 1
      const winners = [0, 1, 2, 3].filter((s) => s % 2 === r.winnerTeam);
      winners.forEach((s) => expect(bals[s].toString()).toBe("21.92")); // 20 - 2 + 4 - 0.08
      [0, 1, 2, 3].filter((s) => !winners.includes(s)).forEach((s) => expect(bals[s].toString()).toBe("18"));
    }
  }, 60_000);

  it("desconexión: si no vuelve en el tiempo configurado pierde y el rival cobra", async () => {
    const [a, b] = [await makeUser(20), await makeUser(20)];
    const pa = player(a, false);
    const pb = player(b, false);
    const created = await pa.emit("room:create", { mode: "PVP", rule: "BLOCK", bet: 5 });
    await pb.emit("room:join", { code: created.code });
    await pa.waitFor((s) => s.status === "ACTIVE");

    pb.socket.close(); // B se cae
    const st = await pa.waitFor((s) => s.players.some((p) => p.seat === 1 && p.disconnectDeadline !== null), 5000);
    expect(st.players.find((p) => p.seat === 1)!.connected).toBe(false);

    const fin = await pa.waitFinished(); // disconnectTimeoutSec = 1
    expect(fin.result!.reason).toBe("FORFEIT");
    expect(fin.result!.winnerTeam).toBe(0);
    expect((await balance(a)).toString()).toBe("24.8");
    expect((await balance(b)).toString()).toBe("15");
    const mp = await prisma.matchPlayer.findFirstOrThrow({ where: { userId: b, match: { code: created.code } } });
    expect(mp.status).toBe("FORFEITED");
  }, 30_000);

  it("reconexión a tiempo conserva la partida", async () => {
    await prisma.systemConfig.update({ where: { id: 1 }, data: { disconnectTimeoutSec: 40 } });
    const [a, b] = [await makeUser(20), await makeUser(20)];
    const pa = player(a, false);
    const pb = player(b, false);
    const created = await pa.emit("room:create", { mode: "PVP", rule: "BLOCK", bet: 3 });
    await pb.emit("room:join", { code: created.code });
    await pb.waitFor((s) => s.status === "ACTIVE");
    const handBefore = pb.state!.view!.myHand;

    pb.socket.close();
    await pa.waitFor((s) => s.players.some((p) => p.seat === 1 && p.disconnectDeadline !== null), 5000);
    const pb2 = player(b, false); // vuelve con un socket nuevo
    const back = await pb2.waitFor((s) => s.status === "ACTIVE");
    expect(back.view!.myHand).toEqual(handBefore);
    await pa.waitFor((s) => s.players.every((p) => p.connected && p.disconnectDeadline === null), 5000);
    // limpieza: cancelar para no dejar fondos bloqueados
    await manager.leaveRoom(a);
  }, 30_000);

  it("no filtra información: el snapshot del rival no contiene mis fichas", async () => {
    const [a, b] = [await makeUser(20), await makeUser(20)];
    const pa = player(a, false);
    const pb = player(b, false);
    const created = await pa.emit("room:create", { mode: "PVP", rule: "DRAW", bet: 2 });
    await pb.emit("room:join", { code: created.code });
    await pa.waitFor((s) => s.status === "ACTIVE");
    await pb.waitFor((s) => s.status === "ACTIVE");
    // Los marcadores ([0,0] al inicio) tienen la misma forma que la ficha 0-0: se quitan para no dar falsos positivos
    // (el test fallaba al azar cuando el rival repartía el doble blanco). Aquí solo importan las fichas reales.
    const { scores, handWins, tileCounts, ...tileData } = pb.state!.view!;
    void scores; void handWins; void tileCounts;
    const jsonB = JSON.stringify({ ...pb.state, view: tileData });
    for (const t of pa.state!.view!.myHand) expect(jsonB).not.toContain(JSON.stringify(t));
    expect(pb.state!.view!.tileCounts).toEqual([7, 7]);
    await manager.leaveRoom(a);
  }, 30_000);

  it("apuesta mínima PvP configurable: rechaza por debajo y acepta el mínimo", async () => {
    const uid = await makeUser(20);
    const p = player(uid, false);
    const low = await p.emit("room:create", { mode: "PVP", rule: "BLOCK", bet: 1 });
    expect(low.ok).toBe(false);
    expect(low.error).toContain("mínima");
    const ok = await p.emit("room:create", { mode: "PVP", rule: "BLOCK", bet: 2 });
    expect(ok.ok).toBe(true);
    await p.emit("room:leave");
  });

  it("tiempo de turno agotado: pierde la mano y el rival cobra", async () => {
    await prisma.systemConfig.update({ where: { id: 1 }, data: { turnTimeoutSec: 1 } });
    resetConfigCache();
    try {
      const [a, b] = [await makeUser(20), await makeUser(20)];
      const pa = player(a, false);
      const pb = player(b, false);
      const created = await pa.emit("room:create", { mode: "PVP", rule: "BLOCK", bet: 5, target: "ONE_HAND" });
      await pb.emit("room:join", { code: created.code });
      const active = await pa.waitFor((s) => s.status === "ACTIVE" && s.turnDeadline !== null);
      expect(active.turnDeadline! - active.serverTime).toBeGreaterThan(0);
      const turnSeat = active.view!.turn;

      const fin = await pa.waitFinished(); // nadie juega: vence el turno
      expect(fin.result!.winnerTeam).toBe(1 - turnSeat);
      const [balA, balB] = [await balance(a), await balance(b)];
      const [win, lose] = turnSeat === 0 ? [balB, balA] : [balA, balB];
      expect(win.toString()).toBe("24.8");
      expect(lose.toString()).toBe("15");
    } finally {
      await prisma.systemConfig.update({ where: { id: 1 }, data: { turnTimeoutSec: 0 } });
      resetConfigCache();
    }
  }, 30_000);

  it("dos turnos agotados seguidos del mismo jugador: pierde la partida", async () => {
    await prisma.systemConfig.update({ where: { id: 1 }, data: { turnTimeoutSec: 1 } });
    resetConfigCache();
    try {
      const [a, b] = [await makeUser(20), await makeUser(20)];
      const pa = player(a, false);
      const pb = player(b, false);
      const created = await pa.emit("room:create", { mode: "PVP", rule: "BLOCK", bet: 5, target: "BEST_OF_3" });
      await pb.emit("room:join", { code: created.code });
      const fin = await pa.waitFinished(60_000); // 3 manos sin jugar: X, Y, X → X pierde por 2 tiempos agotados
      expect(fin.result!.kind).toBe("WINNER");
      expect(fin.view!.outcome!.reason).toBe("FORFEIT");
    } finally {
      await prisma.systemConfig.update({ where: { id: 1 }, data: { turnTimeoutSec: 0 } });
      resetConfigCache();
    }
  }, 60_000);

  it("2v2: el creador elige los equipos; solo él puede moverlos", async () => {
    const ids = [await makeUser(20), await makeUser(20), await makeUser(20), await makeUser(20)];
    const [c, p1, p2, p3] = ids.map((id) => player(id, false));
    const created = await c.emit("room:create", { mode: "PVP", format: "TWO_V_TWO", rule: "BLOCK", bet: 2 });
    expect(created.ok).toBe(true);

    // p1 pide el equipo del creador (team 0) → asiento 2 ; p2 el rival (team 1) → asiento 1
    expect((await p1.emit("room:join", { code: created.code, team: 0 })).ok).toBe(true);
    expect((await p2.emit("room:join", { code: created.code, team: 1 })).ok).toBe(true);
    const seatOf = async (p: TestPlayer) => (await p.waitFor((s) => s.players.length >= 3)).mySeat;
    expect(await seatOf(p1)).toBe(2);
    expect(await seatOf(p2)).toBe(1);
    expect((await p3.emit("room:join", { code: created.code, team: 0 })).error).toBe("Ese equipo está lleno");

    // un no creador no puede mover
    expect((await p1.emit("room:move", { seat: 2, team: 1 })).ok).toBe(false);
    // el creador pasa a p1 al equipo rival: team 1 tiene el asiento 3 libre
    expect((await c.emit("room:move", { seat: 2, team: 1 })).ok).toBe(true);
    await p1.waitFor((s) => s.mySeat === 3);
    const dbSeats = await prisma.matchPlayer.findMany({ where: { match: { code: created.code } }, orderBy: { seat: "asc" } });
    expect(dbSeats.map((x) => [x.seat, x.team])).toEqual([[0, 0], [1, 1], [3, 1]]);
    // equipo rival ya tiene 2: no se puede mover a otro ahí
    expect((await c.emit("room:move", { seat: 0, team: 1 })).error).toBe("Ese equipo está lleno");

    // p3 entra al equipo del creador (asiento 2) y arranca la partida
    expect((await p3.emit("room:join", { code: created.code, team: 0 })).ok).toBe(true);
    const st = await c.waitFor((s) => s.status === "ACTIVE");
    expect(st.view!.numPlayers).toBe(4);
    await c.emit("room:leave");
  }, 30_000);

  it("lobby: lista solo salas PvP públicas en espera, avisa en vivo y las saca al llenarse o cerrarse", async () => {
    const w = await makeUser(0);
    const [a, b, c, d, e] = [await makeUser(20), await makeUser(20), await makeUser(20), await makeUser(20), await makeUser(20)];
    const watcher = player(w, false);
    let latest: OpenRoom[] = [];
    watcher.socket.on("lobby:rooms", (l: OpenRoom[]) => (latest = l));
    const codes = () => latest.map((r) => r.code);

    // sin suscribirse no llegan avisos; al suscribirse se recibe la lista actual
    const watch = (await watcher.emit("lobby:watch")) as Ack & { rooms: OpenRoom[] };
    expect(watch.ok).toBe(true);
    expect(Array.isArray(watch.rooms)).toBe(true);

    // sala pública: aparece con sus datos
    const pa = player(a);
    const pub = await pa.emit("room:create", { mode: "PVP", rule: "BLOCK", bet: 5 });
    await vi.waitFor(() => expect(codes()).toContain(pub.code));
    expect(latest.find((r) => r.code === pub.code)).toMatchObject({ bet: "5", taken: 1, capacity: 2, format: "ONE_V_ONE", rule: "BLOCK" });

    // sala privada: nunca aparece, pero se puede entrar con el código
    const pc = player(c);
    const priv = await pc.emit("room:create", { mode: "PVP", rule: "BLOCK", bet: 5, private: true });
    expect(priv.ok).toBe(true);
    await new Promise((r) => setTimeout(r, 300)); // da tiempo a que llegara un aviso si lo hubiera
    expect(codes()).not.toContain(priv.code);
    expect(manager.listOpenRooms().map((r) => r.code)).not.toContain(priv.code);
    const pd = player(d);
    expect((await pd.emit("room:join", { code: priv.code })).ok).toBe(true);

    // al llenarse la pública, sale de la lista
    const pb = player(b);
    expect((await pb.emit("room:join", { code: pub.code })).ok).toBe(true);
    await vi.waitFor(() => expect(codes()).not.toContain(pub.code));

    // una sala cuyo creador sale también desaparece de la lista
    const pe = player(e, false);
    const tmp = await pe.emit("room:create", { mode: "PVP", rule: "DRAW", bet: 3, format: "TWO_V_TWO" });
    await vi.waitFor(() => expect(latest.find((r) => r.code === tmp.code)).toMatchObject({ taken: 1, capacity: 4 }));
    await pe.emit("room:leave");
    await vi.waitFor(() => expect(codes()).not.toContain(tmp.code));

    // dejar de mirar: ya no llegan avisos
    await watcher.emit("lobby:unwatch");
    const before = latest;
    const again = await pe.emit("room:create", { mode: "PVP", rule: "BLOCK", bet: 3 });
    await new Promise((r) => setTimeout(r, 300));
    expect(latest).toBe(before);
    await pe.emit("room:leave");
    expect(again.ok).toBe(true);

    // las partidas llenas (privada y pública) terminan solas con los jugadores automáticos
    await Promise.all([pa.waitFinished(), pb.waitFinished(), pc.waitFinished(), pd.waitFinished()]);
  }, 90_000);

  it("room:sync devuelve mi sala con equipos y caducidad; null si no estoy en ninguna", async () => {
    const [a, b, c, d, x] = [await makeUser(20), await makeUser(20), await makeUser(20), await makeUser(20), await makeUser(20)];
    const pa = player(a, false);
    const outsider = player(x, false);
    expect(((await outsider.emit("room:sync")) as Ack & { room: unknown }).room).toBeNull();

    const created = await pa.emit("room:create", { mode: "PVP", format: "TWO_V_TWO", rule: "BLOCK", bet: 2 });
    const mine = ((await pa.emit("room:sync")) as Ack & { room: RoomSnapshot }).room;
    expect(mine).toMatchObject({ code: created.code, status: "WAITING", capacity: 4, isPrivate: false, mySeat: 0 });
    expect(mine.players).toEqual([expect.objectContaining({ seat: 0, team: 0, isCreator: true })]);
    expect(mine.expiresAt).toBeGreaterThan(mine.serverTime); // caduca en el futuro
    expect(((await outsider.emit("room:sync")) as Ack & { room: unknown }).room).toBeNull(); // otro sigue sin sala

    // al llenarse la sala y empezar, ya no hay caducidad; los equipos son pares/impares de asiento
    const rest = [player(b), player(c), player(d)];
    for (const p of rest) expect((await p.emit("room:join", { code: created.code })).ok).toBe(true);
    const started = await pa.waitFor((s) => s.status === "ACTIVE");
    expect(started.expiresAt).toBeNull();
    expect(started.players.map((p) => p.team).sort()).toEqual([0, 0, 1, 1]);
    for (const p of [pa, ...rest]) await p.emit("room:leave");
  }, 60_000);
});
