/**
 * Errores internos visibles para el administrador.
 * Cada error inesperado se guarda en la auditoría (acción SYSTEM_ERROR) con un código corto que también se le
 * muestra a quien lo sufrió: así, desde Vercel o el VPS, el admin lo busca en Admin → Auditoría → "Errores del sistema".
 * No guarda datos del usuario ni la petición; solo la ruta, el mensaje técnico recortado y el inicio del stack.
 */
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";

export const SYSTEM_ACTOR = "system";

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);

/** Guarda el error y devuelve su código (E-XXXXXX). Nunca lanza: si falla guardarlo, solo queda en la consola. */
export async function reportError(source: string, e: unknown, userId?: string | null): Promise<string> {
  const ref = `E-${randomBytes(3).toString("hex").toUpperCase()}`;
  console.error(`[${source}] ${ref}`, e);
  try {
    const err = e instanceof Error ? e : new Error(String(e));
    await prisma.auditLog.create({
      data: {
        actorId: userId ?? SYSTEM_ACTOR,
        action: "SYSTEM_ERROR",
        entity: "System",
        entityId: ref,
        data: {
          ruta: source,
          tipo: err.name,
          mensaje: clip(err.message, 300),
          detalle: clip((err.stack ?? "").split("\n").slice(1, 5).map((l) => l.trim()).join(" | "), 500),
        },
      },
    });
  } catch (inner) {
    console.error("[error-report] no se pudo guardar", inner);
  }
  return ref;
}

/** Respuesta 500 estándar de las rutas /api: mensaje claro para el usuario + código para el admin. */
export async function apiError(source: string, e: unknown, userId?: string | null): Promise<Response> {
  const ref = await reportError(source, e, userId);
  return Response.json({ error: `Algo salió mal de nuestro lado. Si sigue pasando, avisa al administrador con este código: ${ref}`, ref }, { status: 500 });
}
