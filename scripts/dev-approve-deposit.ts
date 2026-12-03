/**
 * SOLO DESARROLLO. Aprueba la recarga pendiente más reciente de un usuario saltándose las reglas de admin
 * (en el flujo real la aprueba otro admin desde el panel, etapa 4.3). Sirve para probar retiros e historial.
 *   npx tsx scripts/dev-approve-deposit.ts correo@usuario.com [créditos]
 * Como corre en otro proceso, el aviso NO llega en vivo por el socket: se ve al recargar la página.
 */
import "dotenv/config";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { record } from "@/server/ledger";
import { drainNotify, notify } from "@/server/notify";

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("No se puede usar en producción");
  const [email, creditsArg] = process.argv.slice(2);
  if (!email) throw new Error("Uso: npx tsx scripts/dev-approve-deposit.ts correo@usuario.com [créditos]");

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) throw new Error(`No existe el usuario ${email}`);
  const dep = await prisma.depositRequest.findFirst({ where: { userId: user.id, status: "PENDING" }, orderBy: { createdAt: "desc" } });
  if (!dep) throw new Error("Ese usuario no tiene recargas pendientes");
  const credits = new Prisma.Decimal(creditsArg ?? dep.amountDeclared.toString());

  await prisma.$transaction(async (tx) => {
    const claimed = await tx.depositRequest.updateMany({
      where: { id: dep.id, status: "PENDING" },
      data: { status: "APPROVED", creditsApproved: credits, reviewedById: user.id, reviewedAt: new Date(), adminNote: "Aprobada con script de desarrollo" },
    });
    if (claimed.count === 0) throw new Error("La recarga ya fue atendida");
    await tx.user.update({ where: { id: user.id }, data: { balance: { increment: credits } } });
    await record(tx, { userId: user.id, type: "DEPOSIT", amount: credits, key: `deposit:${dep.id}`, note: "Recarga aprobada (script de desarrollo)" });
  });
  notify({ to: { userId: user.id }, type: "DEPOSIT_APPROVED", title: "¡Recarga aprobada!", lines: [`Se acreditaron <b>${credits.toString()}</b> a tu cuenta.`] });
  await drainNotify();
  console.log(`Recarga ${dep.id} aprobada: +${credits.toString()} para ${email}`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
