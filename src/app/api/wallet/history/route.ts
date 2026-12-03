import { apiError } from "@/server/error-report";
import { auth } from "@/lib/auth";
import { isDateRange } from "@/lib/date-range";
import { HISTORY_KINDS, getDepositsPage, getTransactionsPage, getWithdrawalsPage, type HistoryKind } from "@/server/wallet-history";

/** GET ?kind=transactions|deposits|withdrawals&range=all|today|week|month&cursor=<id> → { items, nextCursor } del usuario con sesión. */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return Response.json({ error: "No autenticado" }, { status: 401 });
  const q = new URL(req.url).searchParams;
  const kind = q.get("kind") as HistoryKind | null;
  const cursor = q.get("cursor") ?? undefined;
  const range = q.get("range") ?? "all";
  if (!kind || !HISTORY_KINDS.includes(kind)) return Response.json({ error: "Tipo inválido" }, { status: 400 });
  if (cursor && cursor.length > 40) return Response.json({ error: "Cursor inválido" }, { status: 400 });
  if (!isDateRange(range)) return Response.json({ error: "Rango inválido" }, { status: 400 });

  const id = session.user.id;
  try {
    const page =
      kind === "transactions" ? await getTransactionsPage(id, cursor, range) : kind === "deposits" ? await getDepositsPage(id, cursor, range) : await getWithdrawalsPage(id, cursor, range);
    return Response.json(page, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    return apiError("api/wallet/history", e, id);
  }
}
