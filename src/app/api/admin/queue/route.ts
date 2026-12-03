import { apiError } from "@/server/error-report";
import { auth } from "@/lib/auth";
import {
  DEPOSIT_STATUSES, WITHDRAWAL_STATUSES, getAdminDepositsPage, getAdminWithdrawalsPage,
  type DepositStatusFilter, type WithdrawalStatusFilter,
} from "@/server/admin-queries";
import { ForbiddenError } from "@/server/permissions";

/** GET ?kind=deposits|withdrawals&status=...&q=texto&cursor=<id> → { items, nextCursor }. Solo admins con el permiso. */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return Response.json({ error: "No autenticado" }, { status: 401 });
  const q = new URL(req.url).searchParams;
  const kind = q.get("kind");
  const status = q.get("status") ?? "";
  const cursor = q.get("cursor") ?? undefined;
  const search = q.get("q") ?? undefined;
  if (cursor && cursor.length > 40) return Response.json({ error: "Cursor inválido" }, { status: 400 });

  try {
    const id = session.user.id;
    let page;
    if (kind === "deposits" && (DEPOSIT_STATUSES as readonly string[]).includes(status)) {
      page = await getAdminDepositsPage(id, status as DepositStatusFilter, cursor, search);
    } else if (kind === "withdrawals" && (WITHDRAWAL_STATUSES as readonly string[]).includes(status)) {
      page = await getAdminWithdrawalsPage(id, status as WithdrawalStatusFilter, cursor, search);
    } else {
      return Response.json({ error: "Parámetros inválidos" }, { status: 400 });
    }
    return Response.json(page, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    if (e instanceof ForbiddenError) return Response.json({ error: "Sin permiso" }, { status: 403 });
    return apiError("api/admin/queue", e, session.user.id);
  }
}
