/**
 * Avisos por correo (SMTP vía nodemailer). Variables de entorno:
 *   SMTP_HOST, SMTP_PORT (587), SMTP_USER, SMTP_PASS, MAIL_FROM
 * Sin SMTP_HOST solo se escribe en consola (útil en desarrollo).
 * Enviar es "dispara y olvida": un fallo de correo NUNCA rompe una operación de dinero.
 */
import nodemailer from "nodemailer";

export interface MailMessage {
  to: string | string[];
  subject: string;
  html: string;
}
interface Transport {
  sendMail(m: { from: string; to: string; subject: string; html: string }): Promise<unknown>;
}

let override: Transport | null = null;
let real: Transport | null | undefined;
const pending = new Set<Promise<unknown>>();

/** Para tests: reemplaza el transporte (p. ej. una bandeja en memoria). */
export const setMailTransport = (t: Transport | null) => (override = t);

function getTransport(): Transport | null {
  if (override) return override;
  if (real !== undefined) return real;
  const host = process.env.SMTP_HOST;
  real = host
    ? nodemailer.createTransport({
        host,
        port: Number(process.env.SMTP_PORT ?? 587),
        secure: Number(process.env.SMTP_PORT) === 465,
        auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
      })
    : null;
  return real;
}

export function sendMail(msg: MailMessage): void {
  const recipients = [...new Set(Array.isArray(msg.to) ? msg.to : [msg.to])].filter(Boolean);
  const t = getTransport();
  if (!t) {
    console.log(`[mail:sin SMTP] → ${recipients.join(", ")} | ${msg.subject}`);
    return;
  }
  const from = process.env.MAIL_FROM ?? "Dominó <no-reply@localhost>";
  for (const to of recipients) {
    const p = t
      .sendMail({ from, to, subject: msg.subject, html: msg.html })
      .catch((e) => console.error("[mail] fallo al enviar a", to, e instanceof Error ? e.message : e))
      .finally(() => pending.delete(p));
    pending.add(p);
  }
}

/** Espera a que terminen los envíos en curso (tests y apagado ordenado). */
export const drainMail = () => Promise.allSettled([...pending]);

// ---- plantillas
export const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const fmt = new Intl.NumberFormat("es-DO", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const money = (n: { toString(): string } | number) => `RD$ ${fmt.format(Number(n.toString()))}`;

export function template(title: string, lines: string[]): string {
  return `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto">
<h2 style="color:#1f2937">${esc(title)}</h2>
${lines.map((l) => `<p style="color:#374151;font-size:15px">${l}</p>`).join("\n")}
<hr style="border:none;border-top:1px solid #e5e7eb"><p style="color:#9ca3af;font-size:12px">Mensaje automático de Dominó.</p></div>`;
}
