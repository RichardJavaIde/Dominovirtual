import { apiError } from "@/server/error-report";
import { auth } from "@/lib/auth";
import { AUDIT_RANGES, AUDIT_TYPES, type AuditRange, type AuditType } from "@/lib/audit-labels";
import { getAuditPage } from "@/server/admin-control";
import { ForbiddenError } from "@/server/permissions";

/** GET ?cursor=<id>&q=texto&type=...&range=... → { items, nextCursor }. Solo admins con MANAGE_ADMINS. */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return Response.json({ error: "No autenticado" }, { status: 401 });
  const p = new URL(req.url).searchParams;
  const cursor = p.get("cursor") ?? undefined;
  const type = p.get("type") ?? "all";
  const range = p.get("range") ?? "all";
  if ((cursor && cursor.length > 40) || !(type in AUDIT_TYPES) || !(range in AUDIT_RANGES)) {
    return Response.json({ error: "Parámetros inválidos" }, { status: 400 });
  }
  try {
    const page = await getAuditPage(session.user.id, cursor, { q: p.get("q") ?? undefined, type: type as AuditType, range: range as AuditRange });
    return Response.json(page, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    if (e instanceof ForbiddenError) return Response.json({ error: "Sin permiso" }, { status: 403 });
    return apiError("api/admin/audit", e, session.user.id);
  }
}
