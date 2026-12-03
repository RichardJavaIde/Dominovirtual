/**
 * Token de un solo uso corto para autenticar el WebSocket.
 * El navegador lo pide a /api/socket-token (con su sesión de Google) y lo manda al conectar.
 * Va firmado con HMAC-SHA256 usando AUTH_SECRET y caduca en 60 s.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

const secret = () => {
  const s = process.env.AUTH_SECRET;
  if (!s) throw new Error("Falta AUTH_SECRET");
  return s;
};

const b64 = (s: string) => Buffer.from(s).toString("base64url");
const sign = (data: string) => createHmac("sha256", secret()).update(data).digest("base64url");

export function signSocketToken(userId: string, ttlSec = 60): string {
  const payload = b64(JSON.stringify({ uid: userId, exp: Date.now() + ttlSec * 1000 }));
  return `${payload}.${sign(payload)}`;
}

/** Devuelve el userId si el token es válido y no caducó; si no, null. */
export function verifySocketToken(token: unknown): string | null {
  if (typeof token !== "string") return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const { uid, exp } = JSON.parse(Buffer.from(payload, "base64url").toString());
    return typeof uid === "string" && typeof exp === "number" && exp > Date.now() ? uid : null;
  } catch {
    return null;
  }
}
