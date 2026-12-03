/**
 * Libro de créditos: ÚNICO lugar que mueve saldo en partidas.
 * Todo ocurre dentro de prisma.$transaction y deja filas en `Transaction` con balanceAfter.
 * Cada operación es idempotente: reclama el estado del Match primero (updateMany con
 * condición de estado), así que aunque se llame dos veces solo se aplica una.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { splitPvpPayout } from "./payouts";

export type Tx = Prisma.TransactionClient;
const D = Prisma.Decimal;
type Decimal = Prisma.Decimal;

// Neon está en la nube: damos margen a las transacciones interactivas.
const TX_OPTS = { maxWait: 10_000, timeout: 30_000 };

export class InsufficientFundsError extends Error {
  constructor(public userId: string) {
    super("Saldo insuficiente");
    this.name = "InsufficientFundsError";
  }
}

export async function getConfig() {
  return prisma.systemConfig.findUniqueOrThrow({ where: { id: 1 } });
}

let cfgCache: { at: number; value: Awaited<ReturnType<typeof getConfig>> } | null = null;
/** Config con caché de 5 s: se usa en cada turno y el panel admin aplica cambios casi al instante. */
export async function getConfigCached() {
  if (cfgCache && Date.now() - cfgCache.at < 5000) return cfgCache.value;
  const value = await getConfig();
  cfgCache = { at: Date.now(), value };
  return value;
}

export const resetConfigCache = () => (cfgCache = null);

export async function record(
  tx: Tx,
  p: { userId: string; type: Prisma.TransactionCreateInput["type"]; amount: Decimal; matchId?: string; key: string; note?: string; adminId?: string },
) {
  const u = await tx.user.findUniqueOrThrow({ where: { id: p.userId }, select: { balance: true } });
  await tx.transaction.create({
    data: {
      userId: p.userId,
      type: p.type,
      amount: p.amount,
      balanceAfter: u.balance,
      matchId: p.matchId,
      adminId: p.adminId,
      idempotencyKey: p.key,
      note: p.note,
    },
  });
}

async function credit(tx: Tx, userId: string, amount: Decimal, type: "BET_WIN" | "BET_REFUND", matchId: string, key: string, note?: string, bonusPart?: Decimal) {
  // bonusPart: en reembolsos, la parte que salió del saldo de bono vuelve a ser bono (no retirable)
  await tx.user.update({
    where: { id: userId },
    data: { balance: { increment: amount }, ...(bonusPart?.gt(0) ? { bonusBalance: { increment: bonusPart } } : {}) },
  });
  await record(tx, { userId, type, amount, matchId, key, note });
}

/** Descuenta solo si hay saldo suficiente (condición en el UPDATE: sin carreras). */
async function debit(tx: Tx, userId: string, amount: Decimal, type: "BET_LOCK" | "HOUSE_FEE", matchId: string, key: string, note?: string, requireFunds = true) {
  const res = await tx.user.updateMany({
    where: requireFunds ? { id: userId, balance: { gte: amount } } : { id: userId },
    data: { balance: { decrement: amount } },
  });
  if (res.count === 0) throw new InsufficientFundsError(userId);
  await record(tx, { userId, type, amount: amount.negated(), matchId, key, note });
}

// ------------------------------------------------------------------ bloqueo

/**
 * Inicio de partida: bloquea la apuesta de cada jugador humano (BET_LOCK) y activa el Match.
 * Todo o nada: si alguien no tiene saldo se revierte todo y se lanza InsufficientFundsError.
 */
export async function lockStakes(p: { matchId: string; bet: Decimal; userIds: string[]; pot: Decimal }) {
  await prisma.$transaction(async (tx) => {
    const claimed = await tx.match.updateMany({
      where: { id: p.matchId, status: "WAITING" },
      data: { status: "ACTIVE", startedAt: new Date(), pot: p.pot },
    });
    if (claimed.count === 0) throw new Error("La partida ya no está en espera");

    for (const userId of [...p.userIds].sort()) {
      // Fila bloqueada (FOR UPDATE): nadie más toca este saldo mientras decidimos cuánto es bono.
      const rows = await tx.$queryRaw<{ balance: Decimal; bonusBalance: Decimal }[]>`SELECT balance, "bonusBalance" FROM "User" WHERE id = ${userId} FOR UPDATE`;
      const u = rows[0];
      if (!u || new D(u.balance).lt(p.bet)) throw new InsufficientFundsError(userId);
      const bonusPart = D.min(new D(u.bonusBalance), p.bet); // el bono se gasta primero
      await tx.user.update({ where: { id: userId }, data: { balance: { decrement: p.bet }, bonusBalance: { decrement: bonusPart } } });
      await record(tx, { userId, type: "BET_LOCK", amount: p.bet.negated(), matchId: p.matchId, key: `lock:${p.matchId}:${userId}`, note: "Apuesta bloqueada" });
      await tx.matchPlayer.updateMany({ where: { matchId: p.matchId, userId }, data: { betLocked: p.bet, bonusLocked: bonusPart } });
    }
    await tx.matchPlayer.updateMany({ where: { matchId: p.matchId, isHouse: true }, data: { betLocked: p.bet } });
  }, TX_OPTS);
}

// --------------------------------------------------------------- liquidación

export interface SettleInput {
  matchId: string;
  kind: "WINNER" | "DRAW";
  winnerTeam: number | null;
  reason: "NORMAL" | "FORFEIT";
  forfeitSeat?: number;
}

export interface SettleSummary {
  kind: "WINNER" | "DRAW";
  winnerTeam: number | null;
  reason: "NORMAL" | "FORFEIT";
  pot: Decimal;
  fee: Decimal;
  payouts: { seat: number; userId: string | null; net: Decimal }[];
}

/** Cierra una partida ACTIVE y reparte. Devuelve null si ya estaba cerrada (idempotente). */
export async function settleMatch(input: SettleInput): Promise<SettleSummary | null> {
  return prisma.$transaction(async (tx) => {
    const claimed = await tx.match.updateMany({
      where: { id: input.matchId, status: "ACTIVE" },
      data: { status: "FINISHED", finishedAt: new Date() },
    });
    if (claimed.count === 0) return null;

    const match = await tx.match.findUniqueOrThrow({ where: { id: input.matchId }, include: { players: true } });
    const cfg = await tx.systemConfig.findUniqueOrThrow({ where: { id: 1 } });
    const players = [...match.players].sort((a, b) => a.seat - b.seat);
    const payouts = new Map<number, Decimal>(players.map((pl) => [pl.seat, new D(0)]));
    let fee = new D(0);
    let houseWon: boolean | null = null;
    let feePercentApplied: Decimal | null = null;

    if (input.kind === "DRAW") {
      // Empate: devolución íntegra, sin comisión.
      for (const pl of players) {
        if (pl.isHouse || !pl.userId) continue;
        await credit(tx, pl.userId, pl.betLocked, "BET_REFUND", match.id, `refund:${match.id}:${pl.userId}`, "Empate", pl.bonusLocked);
        payouts.set(pl.seat, pl.betLocked);
      }
    } else if (match.mode === "PVE") {
      const human = players.find((pl) => !pl.isHouse && pl.userId)!;
      const playerWon = human.team === input.winnerTeam;
      houseWon = !playerWon;
      if (playerWon) {
        // El jugador cobra su apuesta + la apuesta de La Casa. Sin comisión en PvE.
        await credit(tx, human.userId!, match.pot, "BET_WIN", match.id, `win:${match.id}:${human.userId}`, "Victoria vs La Casa");
        payouts.set(human.seat, match.pot);
      }
    } else {
      const winners = players.filter((pl) => pl.team === input.winnerTeam && pl.userId);
      feePercentApplied = cfg.pvpFeePercent;
      const split = splitPvpPayout(match.pot, cfg.pvpFeePercent, winners.length);
      fee = split.fee;
      for (const [i, w] of winners.entries()) {
        const s = split.shares[i];
        await credit(tx, w.userId!, s.gross, "BET_WIN", match.id, `win:${match.id}:${w.userId}`, "Pozo ganado");
        if (s.fee.gt(0)) {
          // La comisión se asienta como descuento al ganador (su parte). Neto = gross - fee.
          await debit(tx, w.userId!, s.fee, "HOUSE_FEE", match.id, `fee:${match.id}:${w.userId}`, `Comisión ${cfg.pvpFeePercent}%`, false);
        }
        payouts.set(w.seat, s.net);
      }
    }

    for (const pl of players) {
      await tx.matchPlayer.update({
        where: { id: pl.id },
        data: {
          payout: payouts.get(pl.seat)!,
          status: input.forfeitSeat === pl.seat ? "FORFEITED" : undefined,
        },
      });
    }
    await tx.match.update({
      where: { id: match.id },
      data: {
        result: input.kind,
        winnerTeam: input.winnerTeam,
        houseWon,
        feeAmount: fee,
        feePercentApplied,
      },
    });

    return {
      kind: input.kind,
      winnerTeam: input.winnerTeam,
      reason: input.reason,
      pot: match.pot,
      fee,
      payouts: players.map((pl) => ({ seat: pl.seat, userId: pl.userId, net: payouts.get(pl.seat)! })),
    };
  }, TX_OPTS);
}

// ----------------------------------------------------------------- cancelar

/** Cancela una partida en espera o activa y devuelve lo bloqueado (BET_REFUND). */
export async function cancelMatch(matchId: string, note = "Partida cancelada"): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const claimed = await tx.match.updateMany({
      where: { id: matchId, status: { in: ["WAITING", "ACTIVE"] } },
      data: { status: "CANCELLED", finishedAt: new Date() },
    });
    if (claimed.count === 0) return false;
    const players = await tx.matchPlayer.findMany({ where: { matchId } });
    for (const pl of players) {
      if (pl.isHouse || !pl.userId || pl.betLocked.lte(0)) continue;
      await credit(tx, pl.userId, pl.betLocked, "BET_REFUND", matchId, `refund:${matchId}:${pl.userId}`, note, pl.bonusLocked);
      await tx.matchPlayer.update({ where: { id: pl.id }, data: { payout: pl.betLocked } });
    }
    return true;
  }, TX_OPTS);
}

/** Al arrancar el servidor: las partidas que quedaron a medias se reembolsan. */
export async function recoverInterruptedMatches(): Promise<number> {
  const stale = await prisma.match.findMany({ where: { status: { in: ["WAITING", "ACTIVE"] } }, select: { id: true } });
  let n = 0;
  for (const m of stale) if (await cancelMatch(m.id, "Reembolso: el servidor se reinició")) n++;
  return n;
}
