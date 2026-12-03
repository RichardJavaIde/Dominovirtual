import { apiError } from "@/server/error-report";
import { auth } from "@/lib/auth";
import { USER_ROLE_FILTERS, getUsersPage, type UserRoleFilter } from "@/server/admin-users";
import { ForbiddenError } from "@/server/permissions";

/** GET ?q=texto&role=all|admins|users&cursor=<id> → { items, nextCursor }. Solo admins con MANAGE_ADMINS o MANAGE_CREDITS. */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return Response.json({ error: "No autenticado" }, { status: 401 });
  const p = new URL(req.url).searchParams;
  const cursor = p.get("cursor") ?? undefined;
  const role = p.get("role") ?? "all";
  if ((cursor && cursor.length > 40) || !(USER_ROLE_FILTERS as readonly string[]).includes(role)) {
    return Response.json({ error: "Parámetros inválidos" }, { status: 400 });
  }
  try {
    const page = await getUsersPage(session.user.id, { cursor, q: p.get("q") ?? undefined, role: role as UserRoleFilter });
    return Response.json(page, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    if (e instanceof ForbiddenError) return Response.json({ error: "Sin permiso" }, { status: 403 });
    return apiError("api/admin/users", e, session.user.id);
  }
}
