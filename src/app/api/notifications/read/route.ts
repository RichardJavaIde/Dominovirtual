import { apiError } from "@/server/error-report";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { markNotificationsRead } from "@/server/notify";

const body = z.object({ ids: z.array(z.string().max(40)).max(100).optional() });

/** POST { ids?: string[] } → marca como leídas esas (o todas si no se envía `ids`). */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return Response.json({ error: "No autenticado" }, { status: 401 });
  const parsed = body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return Response.json({ error: "Datos inválidos" }, { status: 400 });
  try {
    return Response.json({ updated: await markNotificationsRead(session.user.id, parsed.data.ids) });
  } catch (e) {
    return apiError("api/notifications/read", e, session.user.id);
  }
}
