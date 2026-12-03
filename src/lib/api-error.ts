/** Saca el mensaje de error que mandó el servidor (incluye el código para el admin); si no hay, usa `fallback`. */
export async function readApiError(r: Response, fallback = "No se pudo cargar. Intenta de nuevo"): Promise<string> {
  if (r.status === 401) return "Tu sesión terminó. Vuelve a entrar";
  if (r.status === 403) return "No tienes permiso para ver esto";
  const d = (await r.json().catch(() => null)) as { error?: string } | null;
  return d?.error ?? fallback;
}

/** Texto para mostrar a partir de lo que lanzó un `fetch`: el mensaje del servidor o, si ni llegó, un aviso de conexión. */
export function errorText(e: unknown): string {
  if (e instanceof TypeError) return "No hay conexión con el servidor. Revisa tu internet e intenta de nuevo";
  return e instanceof Error && e.message ? e.message : "No se pudo cargar. Intenta de nuevo";
}
