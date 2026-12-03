/**
 * Almacenamiento PRIVADO de comprobantes. Los archivos viven fuera de /public y solo se
 * sirven por una ruta que verifica la sesión. El tipo se decide por los bytes reales
 * (firma del archivo), nunca por el nombre ni por el Content-Type que declare el cliente.
 */
import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

export const MAX_PROOF_BYTES = 5 * 1024 * 1024;

const dir = () => path.resolve(process.env.STORAGE_DIR ?? "./storage", "proofs");

export class StorageError extends Error {}

/** Detecta JPG, PNG o WebP por su firma. Devuelve null si es otra cosa. */
export function sniffImage(buf: Buffer): { mime: string; ext: string } | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { mime: "image/png", ext: "png" };
  }
  if (buf.length >= 12 && buf.subarray(0, 4).toString() === "RIFF" && buf.subarray(8, 12).toString() === "WEBP") {
    return { mime: "image/webp", ext: "webp" };
  }
  return null;
}

export async function saveProof(buf: Buffer): Promise<{ key: string; mime: string }> {
  if (buf.length === 0) throw new StorageError("El archivo está vacío");
  if (buf.length > MAX_PROOF_BYTES) throw new StorageError("La imagen supera los 5 MB");
  const kind = sniffImage(buf);
  if (!kind) throw new StorageError("Solo se aceptan imágenes JPG, PNG o WebP");
  const key = `${randomUUID()}.${kind.ext}`;
  await mkdir(dir(), { recursive: true });
  await writeFile(path.join(dir(), key), buf, { flag: "wx" });
  return { key, mime: kind.mime };
}

/** La clave viene de la BD, pero igual se valida para impedir salirse de la carpeta. */
function safePath(key: string) {
  if (!/^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(key)) throw new StorageError("Clave de archivo inválida");
  return path.join(dir(), key);
}

// async: los errores de validación llegan siempre como promesa rechazada, nunca como excepción síncrona
export async function readProof(key: string) {
  return readFile(safePath(key));
}
export async function deleteProof(key: string) {
  await unlink(safePath(key)).catch(() => undefined);
}
