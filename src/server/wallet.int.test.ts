/**
 * Integración de billetera contra la BD real (usuarios @test.local que se borran al terminar).
 * Ejecutar con: npm run test:int
 */
import "dotenv/config";
import { mkdtempSync, existsSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { grantWelcomeBonus } from "@/lib/credits";
import { cancelMatch, getConfigCached, lockStakes, resetConfigCache } from "./ledger";
import { setMailTransport } from "./mailer";
import { drainNotify } from "./notify";
import { ForbiddenError } from "./permissions";
import { PAGE_SIZE, getTransactionsPage } from "./wallet-history";
import { getAdminDepositsPage, getAdminWithdrawalsPage, getPendingCounts, listAllPlatformAccounts } from "./admin-queries";
import { dayKeyOf, resolvePeriod } from "@/lib/date-range";
import { getAuditPage, getConfigForAdmin, getMetrics } from "./admin-control";
import { getUserDetail, getUsersPage } from "./admin-users";
import {
  WalletError, cancelWithdrawal, createDeposit, createWithdrawal, getWallet, manualAdjust, reviewDeposit,
  reviewWithdrawal, saveBankAccount, setAdminAccess, updateSystemConfig, upsertPlatformAccount,
} from "./wallet";

const RUN = !!process.env.RUN_DB_TESTS;
const D = (x: string | number) => new Prisma.Decimal(x);
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);
const bank = { bankCode: "POPULAR", accountType: "SAVINGS", accountNumber: "123456789", holderName: "Juan Pérez", holderDocument: "001-1234567-8" };

describe.skipIf(!RUN)("Billetera (BD real)", () => {
  const tag = `wal-${Date.now()}`;
  const userIds: string[] = [];
  const outbox: { to: string; subject: string; html: string }[] = [];
  let storageDir: string;
  let platformId: string;
  let originalConfig: Awaited<ReturnType<typeof prisma.systemConfig.findUniqueOrThrow>>;
  let SA: string, DA: string, WA: string;

  async function mk(opts: { role?: "USER" | "ADMIN"; permissions?: string[]; balance?: number; bonus?: number } = {}) {
    const u = await prisma.user.create({
      data: {
        email: `${tag}-${userIds.length}@test.local`, name: `U${userIds.length}`,
        role: opts.role ?? "USER", permissions: (opts.permissions ?? []) as never,
        balance: opts.balance ?? 0, bonusBalance: opts.bonus ?? 0,
      },
    });
    userIds.push(u.id);
    return u.id;
  }
  const bal = async (id: string) => prisma.user.findUniqueOrThrow({ where: { id }, select: { balance: true, bonusBalance: true } });
  const settleMail = () => drainNotify(); // espera a que terminen bandeja + correo
  const deposit = (userId: string, amount: number, extra: Partial<Parameters<typeof createDeposit>[1]> = {}) =>
    createDeposit(userId, { amount, platformAccountId: platformId, file: png, ...extra });
  /** Usuario con saldo real aprobado vía recarga (cumple "requiere recarga previa"). */
  async function funded(real: number, bonus = 0) {
    const u = await mk({ balance: bonus, bonus });
    await saveBankAccount(u, bank);
    const dep = await deposit(u, real);
    await reviewDeposit(SA, dep.id, { action: "approve", credits: real });
    return u;
  }

  beforeAll(async () => {
    storageDir = mkdtempSync(path.join(tmpdir(), "domino-proofs-"));
    process.env.STORAGE_DIR = storageDir;
    setMailTransport({ sendMail: async (m) => void outbox.push(m) });
    originalConfig = await prisma.systemConfig.findUniqueOrThrow({ where: { id: 1 } });
    await prisma.systemConfig.update({
      where: { id: 1 },
      data: { welcomeBonus: 10, minDeposit: 100, maxDeposit: 100000, maxPendingDeposits: 3, minWithdrawal: 100, maxWithdrawalPerRequest: 1000, maxWithdrawalPerDay: 1500, withdrawRequiresDeposit: true },
    });
    resetConfigCache();
    const all = ["MANAGE_CREDITS", "REVIEW_DEPOSITS", "REVIEW_WITHDRAWALS", "MANAGE_CONFIG", "MANAGE_BANK_ACCOUNTS", "VIEW_METRICS", "MANAGE_ADMINS"];
    SA = await mk({ role: "ADMIN", permissions: all });
    DA = await mk({ role: "ADMIN", permissions: ["REVIEW_DEPOSITS"] });
    WA = await mk({ role: "ADMIN", permissions: ["REVIEW_WITHDRAWALS"] });
    platformId = (await upsertPlatformAccount(SA, { bankCode: "BANRESERVAS", accountType: "CHECKING", accountNumber: "9876543210", holderName: "Dominó SRL" })).id;
  }, 30_000);

  afterAll(async () => {
    setMailTransport(null);
    if (userIds.length) {
      await prisma.auditLog.deleteMany({ where: { actorId: { in: userIds } } });
      await prisma.withdrawalRequest.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.depositRequest.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.transaction.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.match.deleteMany({ where: { createdById: { in: userIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    await prisma.platformBankAccount.deleteMany({ where: { holderName: "Dominó SRL" } });
    if (originalConfig) {
      const { id, updatedAt, ...rest } = originalConfig;
      void updatedAt;
      await prisma.systemConfig.update({ where: { id }, data: rest });
    }
    rmSync(storageDir, { recursive: true, force: true });
    await prisma.$disconnect();
  }, 30_000);

  // ---------------------------------------------------------------- recargas
  describe("recargas", () => {
    it("valida monto, archivo y cuenta destino; guarda el comprobante y avisa por correo", async () => {
      const u = await mk();
      await expect(deposit(u, 50)).rejects.toThrow("mínima");
      await expect(deposit(u, 200, { file: Buffer.from("<html>") })).rejects.toThrow("JPG, PNG o WebP");
      await expect(deposit(u, 200, { file: Buffer.alloc(6 * 1024 * 1024, 0xff) })).rejects.toThrow("5 MB");
      await expect(deposit(u, 200, { platformAccountId: "no-existe" })).rejects.toThrow("cuenta");

      outbox.length = 0;
      const before = existsSync(path.join(storageDir, "proofs")) ? readdirSync(path.join(storageDir, "proofs")).length : 0;
      const dep = await deposit(u, 500, { reference: "TRF-1" });
      expect(dep.status).toBe("PENDING");
      expect(readdirSync(path.join(storageDir, "proofs")).length).toBe(before + 1);
      await settleMail();
      const me = (await prisma.user.findUniqueOrThrow({ where: { id: u } })).email;
      const sa = (await prisma.user.findUniqueOrThrow({ where: { id: SA } })).email;
      const da = (await prisma.user.findUniqueOrThrow({ where: { id: DA } })).email;
      const wa = (await prisma.user.findUniqueOrThrow({ where: { id: WA } })).email;
      const to = outbox.map((m) => m.to);
      expect(to).toContain(me);
      expect(to).toContain(sa);
      expect(to).toContain(da); // tiene REVIEW_DEPOSITS
      expect(to).not.toContain(wa); // no lo tiene
      // Bandeja interna: el usuario y los admins con permiso reciben su aviso; el admin sin permiso, no.
      const inbox = async (id: string) => (await prisma.notification.findMany({ where: { userId: id } })).map((n) => n.type);
      expect(await inbox(u)).toEqual(["DEPOSIT_RECEIVED"]);
      expect(await inbox(DA)).toContain("DEPOSIT_PENDING");
      expect(await inbox(WA)).not.toContain("DEPOSIT_PENDING");
    }, 30_000);

    it("limita las recargas pendientes por usuario", async () => {
      const u = await mk();
      for (let i = 0; i < 3; i++) await deposit(u, 100);
      await expect(deposit(u, 100)).rejects.toThrow("pendientes");
    });

    it("el admin define los créditos a acreditar y no se puede atender dos veces", async () => {
      const u = await mk();
      const dep = await deposit(u, 500);
      const r = await reviewDeposit(DA, dep.id, { action: "approve", credits: 450, note: "Comisión bancaria" });
      expect(r.status).toBe("APPROVED");
      expect(r.creditsApproved!.toString()).toBe("450");
      const b = await bal(u);
      expect([b.balance.toString(), b.bonusBalance.toString()]).toEqual(["450", "0"]); // recarga = saldo retirable
      const tx = await prisma.transaction.findFirstOrThrow({ where: { userId: u, type: "DEPOSIT" } });
      expect(tx.amount.toString()).toBe("450");
      expect(tx.adminId).toBe(DA);
      await expect(reviewDeposit(SA, dep.id, { action: "approve", credits: 450 })).rejects.toThrow("ya fue atendida");
      expect((await bal(u)).balance.toString()).toBe("450");
    });

    it("dos admins aprobando a la vez: se acredita una sola vez", async () => {
      const u = await mk();
      const dep = await deposit(u, 300);
      const res = await Promise.allSettled([
        reviewDeposit(SA, dep.id, { action: "approve", credits: 300 }),
        reviewDeposit(DA, dep.id, { action: "approve", credits: 300 }),
      ]);
      expect(res.filter((x) => x.status === "fulfilled")).toHaveLength(1);
      expect((await bal(u)).balance.toString()).toBe("300");
    });

    it("rechazo: exige motivo, no acredita y el correo escapa HTML", async () => {
      const u = await mk();
      const dep = await deposit(u, 300);
      await expect(reviewDeposit(SA, dep.id, { action: "reject", reason: " " })).rejects.toThrow("motivo");
      outbox.length = 0;
      await reviewDeposit(SA, dep.id, { action: "reject", reason: "Foto <b>borrosa</b>" });
      await settleMail();
      expect((await bal(u)).balance.toString()).toBe("0");
      const mail = outbox.find((m) => m.subject === "Recarga rechazada")!;
      expect(mail.html).toContain("&lt;b&gt;borrosa");
      expect(mail.html).not.toContain("<b>borrosa");
    });

    it("permisos: sin REVIEW_DEPOSITS no se puede; nadie atiende lo suyo", async () => {
      const u = await mk();
      const dep = await deposit(u, 300);
      await expect(reviewDeposit(WA, dep.id, { action: "approve", credits: 300 })).rejects.toBeInstanceOf(ForbiddenError);
      await expect(reviewDeposit(u, dep.id, { action: "approve", credits: 300 })).rejects.toBeInstanceOf(ForbiddenError);
      const own = await deposit(SA, 300);
      await expect(reviewDeposit(SA, own.id, { action: "approve", credits: 300 })).rejects.toThrow("tu propia solicitud");
    });
  });

  // ------------------------------------------------------------------- bono
  // ---------------------------------------------------------------- historial paginado
  describe("historial", () => {
    it("pagina por cursor sin repetir ni saltar filas y solo devuelve las del usuario", async () => {
      const u = await mk();
      const other = await mk();
      const total = PAGE_SIZE * 2 + 3;
      const base = Date.now() - 1_000_000;
      await prisma.transaction.createMany({
        data: Array.from({ length: total }, (_, i) => ({
          userId: u, type: "ADMIN_DEPOSIT" as const, amount: D(i + 1), balanceAfter: D(i + 1),
          // Varias filas comparten la misma fecha a propósito: el desempate por id no debe perder ninguna.
          createdAt: new Date(base + Math.floor(i / 4) * 1000), idempotencyKey: `${tag}-h-${u}-${i}`, note: "interna",
        })),
      });
      await prisma.transaction.create({ data: { userId: other, type: "DEPOSIT", amount: D(5), balanceAfter: D(5), idempotencyKey: `${tag}-h-${other}` } });

      const seen: string[] = [];
      let cursor: string | undefined;
      let pages = 0;
      do {
        const p = await getTransactionsPage(u, cursor);
        expect(p.items.length).toBeLessThanOrEqual(PAGE_SIZE);
        expect(p.items.every((t) => t.note === null)).toBe(true); // notas de ajustes del admin no se exponen
        seen.push(...p.items.map((t) => t.id));
        cursor = p.nextCursor ?? undefined;
        pages++;
      } while (cursor);
      expect(pages).toBe(3);
      expect(seen).toHaveLength(total);
      expect(new Set(seen).size).toBe(total);
    });

    it("filtra por fecha: solo trae lo del período y sigue paginando", async () => {
      const u = await mk();
      const day = 86_400_000;
      const mkTx = (i: number, ageMs: number) => ({
        userId: u, type: "ADMIN_DEPOSIT" as const, amount: D(i + 1), balanceAfter: D(i + 1),
        createdAt: new Date(Date.now() - ageMs), idempotencyKey: `${tag}-r-${u}-${i}`,
      });
      await prisma.transaction.createMany({
        data: [mkTx(0, 60 * 1000), mkTx(1, 3 * day), mkTx(2, 10 * day), mkTx(3, 45 * day)],
      });
      const count = async (range?: "all" | "today" | "week" | "month") => (await getTransactionsPage(u, undefined, range)).items.length;
      expect(await count()).toBe(4);
      expect(await count("all")).toBe(4);
      expect(await count("week")).toBe(2); // hace 1 minuto y hace 3 días
      expect(await count("month")).toBe(3); // sin la de hace 45 días
      expect(await count("today")).toBeLessThanOrEqual(1); // la de hace 1 minuto (0 si justo pasó la medianoche)
    });
  });

  // ---------------------------------------------------------------- colas del panel de dinero
  describe("panel admin: colas", () => {
    /** Recorre todas las páginas (en la BD puede haber otras solicitudes pendientes, p. ej. de pruebas manuales). */
    async function findIn<T extends { id: string }>(get: (cursor?: string) => Promise<{ items: T[]; nextCursor: string | null }>, id: string) {
      let cursor: string | undefined;
      do {
        const p = await get(cursor);
        const hit = p.items.find((x) => x.id === id);
        if (hit) return hit;
        cursor = p.nextCursor ?? undefined;
      } while (cursor);
      return undefined;
    }

    it("recargas: exige permiso, muestra usuario y cuenta, y al aprobar pasa de lista con su revisor", async () => {
      const u = await mk();
      const dep = await deposit(u, 300, { reference: "TRF-Q" });
      await expect(getAdminDepositsPage(WA, "PENDING")).rejects.toBeInstanceOf(ForbiddenError); // solo atiende retiros
      await expect(getAdminDepositsPage(u, "PENDING")).rejects.toBeInstanceOf(ForbiddenError); // usuario normal

      const hit = await findIn((c) => getAdminDepositsPage(DA, "PENDING", c), dep.id);
      expect(hit).toMatchObject({ status: "PENDING", amountDeclared: "300", reference: "TRF-Q", reviewer: null });
      expect(hit!.user.email).toContain("@test.local");
      expect(hit!.account).toMatchObject({ bank: "Banreservas", accountNumber: "9876543210" });

      await reviewDeposit(DA, dep.id, { action: "approve", credits: 280 });
      expect(await findIn((c) => getAdminDepositsPage(DA, "PENDING", c), dep.id)).toBeUndefined();
      const done = await findIn((c) => getAdminDepositsPage(DA, "APPROVED", c), dep.id);
      expect(done).toMatchObject({ status: "APPROVED", creditsApproved: "280" });
      expect(done!.reviewer).toBeTruthy();
    });

    it("retiros: exige permiso, muestra los datos para pagar y el rechazo pasa de lista", async () => {
      const u = await funded(400);
      const w = await createWithdrawal(u, 150);
      await expect(getAdminWithdrawalsPage(DA, "PENDING")).rejects.toBeInstanceOf(ForbiddenError); // solo atiende recargas
      const hit = await findIn((c) => getAdminWithdrawalsPage(WA, "PENDING", c), w.id);
      expect(hit).toMatchObject({ amount: "150", bank: "Banco Popular Dominicano", accountNumber: "123456789", holderDocument: "00112345678" });

      await reviewWithdrawal(WA, w.id, { action: "reject", reason: "Datos incorrectos" });
      const rej = await findIn((c) => getAdminWithdrawalsPage(WA, "REJECTED", c), w.id);
      expect(rej).toMatchObject({ status: "REJECTED", rejectReason: "Datos incorrectos" });
    });

    it("búsqueda en las colas: por usuario y por referencia, sin mezclar con otros", async () => {
      const u = await mk();
      const name = (await prisma.user.findUniqueOrThrow({ where: { id: u }, select: { name: true } })).name!;
      const dep = await deposit(u, 210, { reference: "BUSCAME-77" });

      const byRef = await getAdminDepositsPage(DA, "PENDING", undefined, "buscame-77"); // sin distinguir mayúsculas
      expect(byRef.items.map((d) => d.id)).toEqual([dep.id]);
      const byName = await getAdminDepositsPage(DA, "PENDING", undefined, name);
      expect(byName.items.some((d) => d.id === dep.id)).toBe(true);
      expect((await getAdminDepositsPage(DA, "PENDING", undefined, "zzz-nadie")).items).toEqual([]);
      await expect(getAdminDepositsPage(WA, "PENDING", undefined, name)).rejects.toBeInstanceOf(ForbiddenError); // el permiso sigue mandando

      const w = await funded(400);
      const wd = await createWithdrawal(w, 130);
      const byAcc = await getAdminWithdrawalsPage(WA, "PENDING", undefined, "123456789"); // número de cuenta
      expect(byAcc.items.some((x) => x.id === wd.id)).toBe(true);
      const wName = (await prisma.user.findUniqueOrThrow({ where: { id: w }, select: { email: true } })).email;
      expect((await getAdminWithdrawalsPage(WA, "PENDING", undefined, wName)).items.map((x) => x.id)).toEqual([wd.id]);
    });

    it("contadores y cuentas de la plataforma respetan el permiso de cada admin", async () => {
      const cd = await getPendingCounts(DA);
      expect(cd.deposits).toBeGreaterThanOrEqual(0);
      expect(cd.withdrawals).toBeNull();
      const cw = await getPendingCounts(WA);
      expect(cw.deposits).toBeNull();
      expect(cw.withdrawals).not.toBeNull();
      await expect(getPendingCounts(await mk())).rejects.toBeInstanceOf(ForbiddenError);

      expect((await listAllPlatformAccounts(SA)).some((a) => a.id === platformId)).toBe(true);
      await expect(listAllPlatformAccounts(DA)).rejects.toBeInstanceOf(ForbiddenError);
    });
  });

  // ---------------------------------------------------------------- panel de control (config, métricas, auditoría)
  describe("panel admin: control", () => {
    it("configuración: solo con MANAGE_CONFIG y se ve el valor recién guardado", async () => {
      await expect(getConfigForAdmin(DA)).rejects.toBeInstanceOf(ForbiddenError);
      await expect(getConfigForAdmin(await mk())).rejects.toBeInstanceOf(ForbiddenError);
      await updateSystemConfig(SA, { maxPendingDeposits: 4 });
      const c = await getConfigForAdmin(SA);
      expect(c.maxPendingDeposits).toBe("4");
      expect(typeof c.withdrawRequiresDeposit).toBe("boolean");
      await updateSystemConfig(SA, { maxPendingDeposits: 3 });
    });

    it("métricas: exigen VIEW_METRICS y reflejan una recarga aprobada y un retiro pagado", async () => {
      await expect(getMetrics(DA)).rejects.toBeInstanceOf(ForbiddenError);
      const before = await getMetrics(SA);
      const u = await funded(300); // recarga de 300 aprobada
      const w = await createWithdrawal(u, 120);
      await reviewWithdrawal(SA, w.id, { action: "pay", reference: "BANK-1" });
      const after = await getMetrics(SA);
      expect(D(after.period.deposits.approved).minus(before.period.deposits.approved).toString()).toBe("300");
      expect(D(after.period.withdrawals.paid).minus(before.period.withdrawals.paid).toString()).toBe("120");
      expect(after.now.users).toBeGreaterThan(before.now.users);
      expect(D(after.period.house.total).toString()).toBe(D(after.period.house.pveProfit).plus(after.period.house.pvpFees).toString());
      expect(after.days).toEqual([]); // sin periodo no hay desglose

      // Con periodo: «hoy» (RD) incluye lo recién hecho y el desglose lo muestra en su día
      const today = dayKeyOf(Date.now());
      const p = resolvePeriod({ desde: today })!;
      const day = await getMetrics(SA, p);
      expect(day.days).toHaveLength(1);
      expect(day.days[0].day).toBe(today);
      expect(D(day.days[0].deposits).gte(300)).toBe(true);
      expect(D(day.period.deposits.approved).toString()).toBe(D(day.days[0].deposits).toString());
      // un periodo en el pasado lejano no ve nada
      const old = await getMetrics(SA, resolvePeriod({ desde: "2020-01-01", hasta: "2020-01-31" })!);
      expect(old.days).toEqual([]);
      expect(old.period.deposits.approved).toBe("0");
      expect(old.period.matches.finished).toBe(0);
    }, 30_000);

    it("auditoría: exige MANAGE_ADMINS y lista lo último con quién lo hizo y el antes/después", async () => {
      await expect(getAuditPage(DA)).rejects.toBeInstanceOf(ForbiddenError);
      await updateSystemConfig(SA, { pvpMinBet: 2 });
      const page = await getAuditPage(SA);
      expect(page.items.length).toBeLessThanOrEqual(PAGE_SIZE);
      const hit = page.items.find((a) => a.action === "CONFIG_UPDATED" && a.details.some((d) => d.startsWith("pvpMinBet:")));
      expect(hit).toBeTruthy();
      expect(hit!.actor).toBeTruthy();
      expect(hit!.details.join(" ")).toContain("→ 2");
      await prisma.systemConfig.update({ where: { id: 1 }, data: { pvpMinBet: originalConfig.pvpMinBet } });
      resetConfigCache();
    });

    it("auditoría: filtra por tipo, fecha y búsqueda (por quien actuó y por el afectado) y pagina", async () => {
      const u = await mk(); // nombre "U<n>": único dentro de esta ejecución
      const name = (await prisma.user.findUniqueOrThrow({ where: { id: u }, select: { name: true } })).name!;
      await manualAdjust(SA, u, "DEPOSIT", 50, "Cortesía de prueba");

      // tipo: solo créditos manuales, y ninguno de otro tipo
      const credits = await getAuditPage(SA, undefined, { type: "credits" });
      expect(credits.items.length).toBeGreaterThan(0);
      expect(credits.items.every((a) => a.action === "ADMIN_DEPOSIT" || a.action === "ADMIN_WITHDRAW")).toBe(true);

      // búsqueda por el afectado: aparece el ajuste y se muestra su nombre
      const byTarget = await getAuditPage(SA, undefined, { q: name, type: "credits" });
      const hit = byTarget.items.find((a) => a.entityId === u);
      expect(hit).toBeTruthy();
      expect(hit!.target).toBe(name);

      // búsqueda por quien actuó: el admin SA tiene acciones
      const actorName = (await prisma.user.findUniqueOrThrow({ where: { id: SA }, select: { name: true } })).name!;
      const byActor = await getAuditPage(SA, undefined, { q: `${actorName}`, range: "today" });
      expect(byActor.items.some((a) => a.id === hit!.id)).toBe(true);

      // sin coincidencias → vacío
      expect((await getAuditPage(SA, undefined, { q: "zzz-nadie-se-llama-asi" })).items).toEqual([]);

      // paginación con filtro: la segunda página no repite filas de la primera
      const p1 = await getAuditPage(SA, undefined, { range: "today" });
      if (p1.nextCursor) {
        const p2 = await getAuditPage(SA, p1.nextCursor, { range: "today" });
        const seen = new Set(p1.items.map((a) => a.id));
        expect(p2.items.every((a) => !seen.has(a.id))).toBe(true);
      }
    }, 30_000);
  });

  // ---------------------------------------------------------------- usuarios (lista y ficha)
  describe("panel admin: usuarios", () => {
    it("lista: exige MANAGE_ADMINS o MANAGE_CREDITS; busca por correo y filtra por tipo", async () => {
      const CA = await mk({ role: "ADMIN", permissions: ["MANAGE_CREDITS"] });
      const target = await mk({ balance: 25 });
      const email = (await prisma.user.findUniqueOrThrow({ where: { id: target }, select: { email: true } })).email;

      await expect(getUsersPage(DA)).rejects.toBeInstanceOf(ForbiddenError); // solo atiende recargas
      await expect(getUsersPage(target)).rejects.toBeInstanceOf(ForbiddenError); // usuario normal
      const byMail = await getUsersPage(CA, { q: email.toUpperCase() }); // sin distinguir mayúsculas
      expect(byMail.items.map((u) => u.id)).toEqual([target]);
      expect(byMail.items[0]).toMatchObject({ role: "USER", balance: "25" });
      expect((await getUsersPage(CA, { q: email, role: "admins" })).items).toEqual([]); // no es admin
      expect((await getUsersPage(SA, { q: email, role: "users" })).items).toHaveLength(1);
      const admins = await getUsersPage(SA, { role: "admins" });
      expect(admins.items.every((u) => u.role === "ADMIN")).toBe(true);
    });

    it("ficha: cada bloque depende del permiso de quien mira; no hay datos bancarios", async () => {
      const CA = await mk({ role: "ADMIN", permissions: ["MANAGE_CREDITS"] });
      const target = await funded(300); // tiene cuenta bancaria guardada y una recarga aprobada

      await expect(getUserDetail(DA, target)).rejects.toBeInstanceOf(ForbiddenError);
      expect(await getUserDetail(SA, "no-existe")).toBeNull();

      const asCredits = (await getUserDetail(CA, target))!;
      expect(asCredits.can).toEqual({ adjust: true, access: false, isSelf: false });
      expect(asCredits.permissions).toBeNull(); // no gestiona accesos: no ve permisos
      expect([asCredits.balance, asCredits.withdrawable]).toEqual(["300", "300"]);
      expect(asCredits.recent.length).toBeGreaterThan(0);
      expect(JSON.stringify(asCredits)).not.toContain("123456789"); // número de cuenta del usuario

      const asBoss = (await getUserDetail(SA, target))!;
      expect(asBoss.can).toEqual({ adjust: true, access: true, isSelf: false });
      expect(asBoss.permissions).toEqual([]);
      expect((await getUserDetail(SA, SA))!.can.isSelf).toBe(true);
    });

    it("accesos: un usuario inexistente da un mensaje claro", async () => {
      await expect(setAdminAccess(SA, "no-existe", { role: "ADMIN", permissions: [] })).rejects.toThrow("no encontrado");
    });
  });

  describe("bono de bienvenida", () => {
    it("va al saldo de bono: se juega pero no se retira", async () => {
      const u = await mk();
      await grantWelcomeBonus(u);
      const w = await getWallet(u);
      expect([w.balance.toString(), w.bonusBalance.toString(), w.withdrawable.toString()]).toEqual(["10", "10", "0"]);
      await saveBankAccount(u, bank);
      await expect(createWithdrawal(u, 100)).rejects.toThrow("recarga aprobada");
    });

    it("el bono se gasta primero al apostar y vuelve como bono en un reembolso", async () => {
      const u = await mk({ balance: 20, bonus: 10 });
      for (const bet of [4, 15]) {
        const m = await prisma.match.create({
          data: { mode: "PVP", rule: "BLOCK", betAmount: bet, createdById: u, players: { create: [{ userId: u, seat: 0, team: 0 }] } },
        });
        await lockStakes({ matchId: m.id, bet: D(bet), userIds: [u], pot: D(bet) });
        const b = await bal(u);
        if (bet === 4) expect([b.balance.toString(), b.bonusBalance.toString()]).toEqual(["16", "6"]);
        else expect([b.balance.toString(), b.bonusBalance.toString()]).toEqual(["5", "0"]); // 6 bono + 9 real... ver abajo
        await cancelMatch(m.id);
        const after = await bal(u);
        expect([after.balance.toString(), after.bonusBalance.toString()]).toEqual(["20", "10"]);
      }
    });

    it("la BD impide un bono mayor que el saldo", async () => {
      const u = await mk({ balance: 5, bonus: 5 });
      await expect(prisma.$executeRaw`UPDATE "User" SET "bonusBalance" = 99 WHERE id = ${u}`).rejects.toThrow();
    });
  });

  // ----------------------------------------------------------------- retiros
  describe("retiros", () => {
    it("valida datos bancarios, mínimo, máximo y saldo retirable (sin bono)", async () => {
      const noBank = await mk({ balance: 500 });
      await expect(createWithdrawal(noBank, 100)).rejects.toThrow("datos bancarios");

      const u = await funded(200, 10); // 200 real + 10 bono
      await expect(createWithdrawal(u, 50)).rejects.toThrow("mínimo");
      await expect(createWithdrawal(u, 5000)).rejects.toThrow("máximo");
      await expect(createWithdrawal(u, 205)).rejects.toThrow("Saldo retirable insuficiente"); // 210 total pero 10 es bono
      const w = await createWithdrawal(u, 150);
      const b = await bal(u);
      expect([b.balance.toString(), b.bonusBalance.toString()]).toEqual(["60", "10"]);
      const hold = await prisma.transaction.findFirstOrThrow({ where: { userId: u, type: "WITHDRAW_HOLD" } });
      expect(hold.amount.toString()).toBe("-150");
      expect(w.status).toBe("PENDING");
    });

    it("exige una recarga aprobada, salvo que el admin lo desactive", async () => {
      const u = await mk({ balance: 500 }); // saldo sin recarga (p. ej. ganado jugando)
      await saveBankAccount(u, bank);
      await expect(createWithdrawal(u, 100)).rejects.toThrow("recarga aprobada");
      await updateSystemConfig(SA, { withdrawRequiresDeposit: false });
      expect((await createWithdrawal(u, 100)).status).toBe("PENDING");
      await updateSystemConfig(SA, { withdrawRequiresDeposit: true });
    });

    it("límite diario configurable", async () => {
      const u = await funded(3000);
      await createWithdrawal(u, 1000);
      await createWithdrawal(u, 500); // 1500 = límite
      await expect(createWithdrawal(u, 100)).rejects.toThrow("límite diario");
      await updateSystemConfig(SA, { maxWithdrawalPerDay: 2000 });
      await createWithdrawal(u, 100); // ahora sí
      await updateSystemConfig(SA, { maxWithdrawalPerDay: 1500 });
    }, 30_000);

    it("dos retiros simultáneos no pueden gastar el mismo saldo", async () => {
      const u = await funded(300);
      const res = await Promise.allSettled([createWithdrawal(u, 200), createWithdrawal(u, 200)]);
      expect(res.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect((await bal(u)).balance.toString()).toBe("100");
    });

    it("pagar: no mueve saldo, guarda referencia, avisa y no se repite", async () => {
      const u = await funded(400);
      const w = await createWithdrawal(u, 250);
      await expect(reviewWithdrawal(DA, w.id, { action: "pay", reference: "TRF-9" })).rejects.toBeInstanceOf(ForbiddenError);
      await expect(reviewWithdrawal(WA, w.id, { action: "pay", reference: "" })).rejects.toThrow("referencia");
      outbox.length = 0;
      const paid = await reviewWithdrawal(WA, w.id, { action: "pay", reference: "TRF-9" });
      await settleMail();
      expect(paid.status).toBe("PAID");
      expect(paid.paymentReference).toBe("TRF-9");
      expect((await bal(u)).balance.toString()).toBe("150");
      expect(outbox.some((m) => m.subject === "Retiro depositado" && m.html.includes("TRF-9"))).toBe(true);
      await expect(reviewWithdrawal(SA, w.id, { action: "reject", reason: "tarde" })).rejects.toThrow("ya fue atendida");
    });

    it("rechazar devuelve el monto; el usuario puede cancelar solo lo suyo y pendiente", async () => {
      const u = await funded(400);
      const w1 = await createWithdrawal(u, 200);
      await reviewWithdrawal(WA, w1.id, { action: "reject", reason: "Cuenta inválida" });
      expect((await bal(u)).balance.toString()).toBe("400");
      expect(await prisma.transaction.count({ where: { userId: u, type: "WITHDRAW_RELEASE" } })).toBe(1);

      const w2 = await createWithdrawal(u, 100);
      const other = await mk();
      await expect(cancelWithdrawal(other, w2.id)).rejects.toThrow("No se puede cancelar");
      await cancelWithdrawal(u, w2.id);
      expect((await bal(u)).balance.toString()).toBe("400");
      await expect(cancelWithdrawal(u, w2.id)).rejects.toThrow("No se puede cancelar");
    });

    it("la solicitud conserva los datos bancarios del momento aunque luego se editen", async () => {
      const u = await funded(300);
      const w = await createWithdrawal(u, 100);
      await saveBankAccount(u, { ...bank, accountNumber: "999999999" });
      const saved = await prisma.withdrawalRequest.findUniqueOrThrow({ where: { id: w.id } });
      expect(saved.accountNumber).toBe("123456789");
      expect(saved.holderDocument).toBe("00112345678");
    });
  });

  // ---------------------------------------------------- ajustes y permisos
  describe("admin: ajustes, permisos y configuración", () => {
    it("ajuste manual: requiere permiso y motivo; no a sí mismo; recorta el bono si hace falta", async () => {
      const u = await mk({ balance: 10, bonus: 10 });
      await expect(manualAdjust(DA, u, "DEPOSIT", 50, "x")).rejects.toBeInstanceOf(ForbiddenError);
      await expect(manualAdjust(SA, SA, "DEPOSIT", 50, "propio")).rejects.toThrow("propio saldo");
      await expect(manualAdjust(SA, u, "DEPOSIT", 50, "")).rejects.toThrow("motivo");
      const up = await manualAdjust(SA, u, "DEPOSIT", 50, "Compensación");
      expect(up.balance.toString()).toBe("60");
      const down = await manualAdjust(SA, u, "WITHDRAW", 55, "Corrección");
      expect([down.balance.toString(), down.bonusBalance.toString()]).toEqual(["5", "5"]); // bono recortado
      await expect(manualAdjust(SA, u, "WITHDRAW", 99, "demasiado")).rejects.toThrow("saldo suficiente");
    });

    it("roles configurables: solo MANAGE_ADMINS asigna; valida permisos; degradar los limpia", async () => {
      const x = await mk();
      await expect(setAdminAccess(DA, x, { role: "ADMIN", permissions: ["REVIEW_DEPOSITS"] })).rejects.toBeInstanceOf(ForbiddenError);
      await expect(setAdminAccess(SA, x, { role: "ADMIN", permissions: ["SER_DIOS"] })).rejects.toThrow("desconocidos");
      await expect(setAdminAccess(SA, SA, { role: "USER", permissions: [] })).rejects.toThrow("tus propios permisos");
      const a = await setAdminAccess(SA, x, { role: "ADMIN", permissions: ["REVIEW_WITHDRAWALS", "VIEW_METRICS"] });
      expect(a.permissions.sort()).toEqual(["REVIEW_WITHDRAWALS", "VIEW_METRICS"]);
      // el nuevo admin puede atender retiros pero no recargas
      const u = await funded(200);
      const w = await createWithdrawal(u, 100);
      await expect(reviewWithdrawal(x, w.id, { action: "pay", reference: "OK-1" })).resolves.toMatchObject({ status: "PAID" });
      const dep = await deposit(u, 100);
      await expect(reviewDeposit(x, dep.id, { action: "approve", credits: 100 })).rejects.toBeInstanceOf(ForbiddenError);
      const d = await setAdminAccess(SA, x, { role: "USER", permissions: ["REVIEW_DEPOSITS"] });
      expect([d.role, d.permissions.length]).toEqual(["USER", 0]);
    });

    it("configuración: permiso, rangos y coherencia; aplica al instante y deja auditoría", async () => {
      await expect(updateSystemConfig(DA, { minWithdrawal: 200 })).rejects.toBeInstanceOf(ForbiddenError);
      await expect(updateSystemConfig(SA, { pvpFeePercent: 90 })).rejects.toThrow();
      await expect(updateSystemConfig(SA, { campoInventado: 1 })).rejects.toThrow();
      await expect(updateSystemConfig(SA, { minWithdrawal: 5000 })).rejects.toThrow("retiro máximo");
      await updateSystemConfig(SA, { minWithdrawal: 300, turnTimeoutSec: 30 });
      const cfg = await getConfigCached();
      expect([cfg.minWithdrawal.toString(), cfg.turnTimeoutSec]).toEqual(["300", 30]);
      const u = await funded(500);
      await expect(createWithdrawal(u, 200)).rejects.toThrow("retiro mínimo es RD$");
      await updateSystemConfig(SA, { minWithdrawal: 100, turnTimeoutSec: originalConfig.turnTimeoutSec });
      expect(await prisma.auditLog.count({ where: { actorId: SA, action: "CONFIG_UPDATED" } })).toBeGreaterThanOrEqual(2);
    });

    it("deja registro de auditoría de las acciones de admin", async () => {
      const actions = (await prisma.auditLog.findMany({ where: { actorId: { in: [SA, DA, WA] } }, select: { action: true } })).map((a) => a.action);
      for (const a of ["DEPOSIT_APPROVED", "DEPOSIT_REJECTED", "WITHDRAWAL_PAID", "WITHDRAWAL_REJECTED", "ADMIN_DEPOSIT", "ADMIN_ACCESS_CHANGED", "PLATFORM_ACCOUNT_CREATED"]) {
        expect(actions).toContain(a);
      }
    });
  });
});
