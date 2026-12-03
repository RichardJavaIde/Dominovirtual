/**
 * Notificaciones: UNA sola función (`notify`) que reparte cada aviso por varios canales.
 *
 *   - inapp: fila en `Notification` (bandeja) + evento Socket.io `notification:new` en vivo.
 *   - email: respaldo vía mailer.ts (si no hay SMTP solo escribe en consola).
 *   - (futuro) telegram para admins, whatsapp: se añaden como un canal más en CHANNELS.
 *
 * "Dispara y olvida": cada canal falla por separado y NUNCA rompe una operación de dinero.
 */
import { prisma } from "@/lib/prisma";
import { drainMail, sendMail, template } from "./mailer";
import type { PermissionKey } from "./permissions";
import { emitToUser } from "./realtime";

export type NotificationType =
  | "DEPOSIT_PENDING" // admin: hay una recarga por revisar
  | "DEPOSIT_RECEIVED"
  | "DEPOSIT_APPROVED"
  | "DEPOSIT_REJECTED"
  | "WITHDRAWAL_PENDING" // admin: hay un retiro por atender
  | "WITHDRAWAL_RECEIVED"
  | "WITHDRAWAL_PAID"
  | "WITHDRAWAL_REJECTED";

/** A un usuario concreto, o a todos los admins que tengan cierto permiso. */
export type Recipient = { userId: string } | { admins: PermissionKey };

export interface NotifyInput {
  to: Recipient;
  type: NotificationType;
  /** Asunto del correo (por defecto, el título). */
  subject?: string;
  title: string;
  /** Líneas en HTML ya escapado (se usan tal cual en el correo; en la bandeja se pasan a texto plano). */
  lines: string[];
  /** Ruta interna, ej. "/admin". En el correo se convierte en enlace absoluto con APP_URL. */
  link?: string;
}

interface Target {
  id: string;
  email: string;
}
interface Ctx extends NotifyInput {
  targets: Target[];
  body: string; // texto plano
}
type Channel = (ctx: Ctx) => Promise<void>;

const appUrl = () => process.env.APP_URL ?? "";

/** HTML escapado → texto plano para la bandeja (el cliente lo pinta como texto, nunca como HTML). */
export function toPlainText(html: string): string {
  return html
    .replace(/<[^>]*>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

// ------------------------------------------------------------------ canales
const inapp: Channel = async (ctx) => {
  if (!ctx.targets.length) return;
  const rows = await prisma.notification.createManyAndReturn({
    data: ctx.targets.map((t) => ({ userId: t.id, type: ctx.type, title: ctx.title, body: ctx.body, link: ctx.link ?? null })),
  });
  for (const n of rows) {
    emitToUser(n.userId, "notification:new", {
      id: n.id, type: n.type, title: n.title, body: n.body, link: n.link, createdAt: n.createdAt.toISOString(),
    });
  }
};

const email: Channel = async (ctx) => {
  if (!ctx.targets.length) return;
  const lines = ctx.link ? [...ctx.lines, `<a href="${appUrl()}${ctx.link}">Abrir en la app</a>`] : ctx.lines;
  sendMail({ to: ctx.targets.map((t) => t.email), subject: ctx.subject ?? ctx.title, html: template(ctx.title, lines) });
};

const CHANNELS: { name: string; run: Channel }[] = [
  { name: "inapp", run: inapp },
  { name: "email", run: email },
];

// ------------------------------------------------------------------ envío
const pending = new Set<Promise<unknown>>();

async function resolveTargets(to: Recipient): Promise<Target[]> {
  if ("userId" in to) {
    const u = await prisma.user.findUnique({ where: { id: to.userId }, select: { id: true, email: true } });
    return u ? [u] : [];
  }
  return prisma.user.findMany({
    where: { role: "ADMIN", permissions: { has: to.admins } },
    select: { id: true, email: true },
  });
}

export function notify(input: NotifyInput): void {
  const p = (async () => {
    const targets = await resolveTargets(input.to);
    const ctx: Ctx = { ...input, targets, body: input.lines.map(toPlainText).join(" ") };
    for (const ch of CHANNELS) {
      try {
        await ch.run(ctx);
      } catch (e) {
        console.error(`[notify:${ch.name}]`, e instanceof Error ? e.message : e);
      }
    }
  })()
    .catch((e) => console.error("[notify]", e instanceof Error ? e.message : e))
    .finally(() => pending.delete(p));
  pending.add(p);
}

/** Espera a que terminen los avisos en curso (tests y apagado ordenado). */
export async function drainNotify() {
  await Promise.allSettled([...pending]);
  await drainMail();
}

// ------------------------------------------------------------------ bandeja (lectura)
export async function listNotifications(userId: string, limit = 30) {
  const [items, unread] = await Promise.all([
    prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: Math.min(Math.max(limit, 1), 100),
      select: { id: true, type: true, title: true, body: true, link: true, readAt: true, createdAt: true },
    }),
    prisma.notification.count({ where: { userId, readAt: null } }),
  ]);
  return { items, unread };
}

/** Marca como leídas las indicadas (solo las del propio usuario) o, sin `ids`, todas. */
export async function markNotificationsRead(userId: string, ids?: string[]) {
  const r = await prisma.notification.updateMany({
    where: { userId, readAt: null, ...(ids ? { id: { in: ids } } : {}) },
    data: { readAt: new Date() },
  });
  return r.count;
}
