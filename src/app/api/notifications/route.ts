import { apiError } from "@/server/error-report";
import { auth } from "@/lib/auth";
import { listNotifications } from "@/server/notify";

/** GET ?limit=30 → { items, unread } (bandeja del usuario con sesión). */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return Response.json({ error: "No autenticado" }, { status: 401 });
  const limit = Number(new URL(req.url).searchParams.get("limit") ?? 30);
  try {
    return Response.json(await listNotifications(session.user.id, Number.isFinite(limit) ? limit : 30));
  } catch (e) {
    return apiError("api/notifications", e, session.user.id);
  }
}
