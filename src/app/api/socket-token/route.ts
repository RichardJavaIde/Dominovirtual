import { auth } from "@/lib/auth";
import { signSocketToken } from "@/server/socket-token";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return Response.json({ error: "No autenticado" }, { status: 401 });
  return Response.json({ token: signSocketToken(session.user.id) });
}
