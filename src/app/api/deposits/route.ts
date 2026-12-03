import { auth } from "@/lib/auth";
import { StorageError, MAX_PROOF_BYTES } from "@/server/storage";
import { WalletError, createDeposit } from "@/server/wallet";

/** POST multipart: amount, platformAccountId, reference?, proof (imagen JPG/PNG/WebP, máx. 5 MB). */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return Response.json({ error: "No autenticado" }, { status: 401 });

  // Corta antes de leer el cuerpo si ya se sabe que es demasiado grande.
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_PROOF_BYTES + 100_000) return Response.json({ error: "La imagen supera los 5 MB" }, { status: 413 });

  try {
    const form = await req.formData();
    const file = form.get("proof");
    if (!(file instanceof File)) throw new WalletError("Adjunta la foto del comprobante");
    const dep = await createDeposit(session.user.id, {
      amount: form.get("amount"),
      reference: String(form.get("reference") ?? ""),
      platformAccountId: String(form.get("platformAccountId") ?? ""),
      file: Buffer.from(await file.arrayBuffer()),
    });
    return Response.json({ id: dep.id, status: dep.status }, { status: 201 });
  } catch (e) {
    if (e instanceof WalletError || e instanceof StorageError) return Response.json({ error: e.message }, { status: 400 });
    console.error("[api/deposits]", e);
    return Response.json({ error: "Error interno" }, { status: 500 });
  }
}
