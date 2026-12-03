import { auth } from "@/lib/auth";
import { notify } from "@/server/notify";

/** SOLO DESARROLLO: te envía un aviso a ti mismo (bandeja + socket en vivo + correo/consola). */
export async function POST() {
  if (process.env.NODE_ENV === "production") return new Response(null, { status: 404 });
  const session = await auth();
  if (!session?.user?.id) return Response.json({ error: "No autenticado" }, { status: 401 });
  notify({
    to: { userId: session.user.id },
    type: "DEPOSIT_APPROVED",
    title: "Notificación de prueba",
    lines: [`Si ves esto en la campana, <b>todo funciona</b> (${new Date().toLocaleTimeString("es-DO")}).`],
  });
  return Response.json({ ok: true });
}
