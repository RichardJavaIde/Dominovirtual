// Uso: npx tsx scripts/test-mail.ts destino@correo.com
import "dotenv/config";
import { drainMail, sendMail, template } from "@/server/mailer";

const to = process.argv[2];
if (!to) {
  console.error("Falta el destinatario: npx tsx scripts/test-mail.ts destino@correo.com");
  process.exit(1);
}
if (!process.env.SMTP_HOST) {
  console.error("Falta SMTP_HOST en .env (sin eso los correos solo se imprimen en consola).");
  process.exit(1);
}

sendMail({
  to,
  subject: "Prueba de correo - Dominó",
  html: template("¡Funciona!", ["Si lees esto, los avisos de recargas y retiros llegarán a los usuarios."]),
});
drainMail().then(() => console.log(`Enviado (si no hay errores arriba) a ${to}`));
