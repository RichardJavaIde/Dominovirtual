import "dotenv/config";
import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { AUDIT_TYPES } from "@/lib/audit-labels";
import { apiError, reportError } from "./error-report";

const RUN = !!process.env.RUN_DB_TESTS;
const refs: string[] = [];

describe.skipIf(!RUN)("errores visibles para el admin", () => {
  afterAll(async () => {
    await prisma.auditLog.deleteMany({ where: { entity: "System", entityId: { in: refs } } });
    await prisma.$disconnect();
  });

  it("guarda el error en la auditoría con un código y sin datos de la petición", async () => {
    const ref = await reportError("api/prueba", new Error("fallo de prueba"));
    refs.push(ref);
    expect(ref).toMatch(/^E-[0-9A-F]{6}$/);
    const row = await prisma.auditLog.findFirst({ where: { entityId: ref } });
    expect(row).toMatchObject({ action: "SYSTEM_ERROR", entity: "System", actorId: "system" });
    expect(row?.data).toMatchObject({ ruta: "api/prueba", mensaje: "fallo de prueba" });
    expect(AUDIT_TYPES.errors.actions).toContain(row!.action);
  });

  it("la respuesta 500 trae el código y no muestra el mensaje técnico", async () => {
    const res = await apiError("api/prueba", new Error("secreto interno de la BD"), null);
    const body = (await res.json()) as { error: string; ref: string };
    refs.push(body.ref);
    expect(res.status).toBe(500);
    expect(body.error).toContain(body.ref);
    expect(body.error).not.toContain("secreto");
  });
});
