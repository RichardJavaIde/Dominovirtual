import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  // Crea la fila única de configuración; si ya existe no pisa lo que cambió el admin.
  await prisma.systemConfig.upsert({
    where: { id: 1 },
    update: {},
    create: {
      id: 1,
      houseRtpPercent: 40,
      pvpFeePercent: 2,
      disconnectTimeoutSec: 40,
      houseMinBet: 1,
      houseMaxBet: 10,
      welcomeBonus: 10,
    },
  });
  console.log("SystemConfig listo");
}

main().finally(() => prisma.$disconnect());
