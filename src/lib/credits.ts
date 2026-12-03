import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/**
 * Da el bono de bienvenida de forma atómica e idempotente:
 * la clave "welcome:<userId>" es única, así que nunca se paga dos veces.
 */
export async function grantWelcomeBonus(userId: string) {
  try {
    await prisma.$transaction(async (tx) => {
      const cfg = await tx.systemConfig.findUnique({ where: { id: 1 } });
      const bonus = cfg?.welcomeBonus ?? new Prisma.Decimal(10);

      const user = await tx.user.update({
        where: { id: userId },
        data: { balance: { increment: bonus }, bonusBalance: { increment: bonus } }, // bono: jugable, no retirable
        select: { balance: true },
      });

      await tx.transaction.create({
        data: {
          userId,
          type: "WELCOME_BONUS",
          amount: bonus,
          balanceAfter: user.balance,
          idempotencyKey: `welcome:${userId}`,
          note: "Bono de bienvenida",
        },
      });
    });
  } catch (e) {
    // P2002 = clave única repetida: el bono ya se había dado, no hacemos nada.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return;
    throw e;
  }
}
