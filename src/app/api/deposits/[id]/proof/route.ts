import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { hasPermission } from "@/server/permissions";
import { readProof } from "@/server/storage";

/** Comprobante: solo lo ve su dueño o un admin con permiso REVIEW_DEPOSITS (verificado en la BD). */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) return Response.json({ error: "No autenticado" }, { status: 401 });
  const { id } = await ctx.params;

  const dep = await prisma.depositRequest.findUnique({ where: { id }, select: { userId: true, proofKey: true, proofMime: true } });
  if (!dep) return Response.json({ error: "No encontrado" }, { status: 404 });

  if (dep.userId !== session.user.id) {
    const me = await prisma.user.findUnique({ where: { id: session.user.id }, select: { role: true, permissions: true } });
    if (!me || !hasPermission(me, "REVIEW_DEPOSITS")) return Response.json({ error: "No encontrado" }, { status: 404 });
  }

  const data = await readProof(dep.proofKey);
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": dep.proofMime,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
    },
  });
}
