// Uso: npx tsx prisma/promote-admin.ts tu@correo.com   (da rol ADMIN con TODOS los permisos)
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const email = process.argv[2];

async function main() {
  if (!email) throw new Error("Falta el email");
  const u = await prisma.user.update({ where: { email }, data: {
      role: "ADMIN",
      permissions: ["MANAGE_CREDITS", "REVIEW_DEPOSITS", "REVIEW_WITHDRAWALS", "MANAGE_CONFIG", "MANAGE_BANK_ACCOUNTS", "VIEW_METRICS", "MANAGE_ADMINS"],
    },
  });
  console.log(`${u.email} ahora es ADMIN`);
}

main().finally(() => prisma.$disconnect());
