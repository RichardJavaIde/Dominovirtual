import { describe, expect, it } from "vitest";
import { sniffImage, readProof } from "./storage";
import { parseMoney } from "./wallet";
import { bankAccountSchema } from "./wallet";
import { esc, money } from "./mailer";

const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32)]);
const webp = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBP"), Buffer.alloc(8)]);

describe("comprobantes: tipo real por firma", () => {
  it("acepta JPG, PNG y WebP", () => {
    expect(sniffImage(jpg)?.mime).toBe("image/jpeg");
    expect(sniffImage(png)?.mime).toBe("image/png");
    expect(sniffImage(webp)?.mime).toBe("image/webp");
  });
  it("rechaza texto, HTML, SVG y ejecutables aunque se disfracen", () => {
    expect(sniffImage(Buffer.from("<html><script>alert(1)</script>"))).toBeNull();
    expect(sniffImage(Buffer.from("<svg onload=alert(1)>"))).toBeNull();
    expect(sniffImage(Buffer.from("MZ\x90\x00"))).toBeNull();
    expect(sniffImage(Buffer.alloc(0))).toBeNull();
  });
  it("no deja leer fuera de la carpeta", async () => {
    await expect(readProof("../../etc/passwd")).rejects.toThrow("inválida");
    await expect(readProof("..\\..\\secret.png")).rejects.toThrow("inválida");
  });
});

describe("validaciones", () => {
  it("parseMoney acepta 2 decimales y rechaza el resto", () => {
    expect(parseMoney("150.50").toString()).toBe("150.5");
    for (const bad of [0, -5, "abc", "10.999", NaN, Infinity, 1e12, null, undefined]) {
      expect(() => parseMoney(bad)).toThrow();
    }
  });
  it("cuenta bancaria: normaliza la cédula y valida formato", () => {
    const ok = bankAccountSchema.parse({ bankCode: "POPULAR", accountType: "SAVINGS", accountNumber: "123456789", holderName: "Juan Pérez", holderDocument: "001-1234567-8" });
    expect(ok.holderDocument).toBe("00112345678");
    const base = { bankCode: "POPULAR", accountType: "SAVINGS", accountNumber: "123456789", holderName: "Juan Pérez", holderDocument: "00112345678" };
    expect(bankAccountSchema.safeParse({ ...base, bankCode: "BANCO_FALSO" }).success).toBe(false);
    expect(bankAccountSchema.safeParse({ ...base, accountNumber: "12ab" }).success).toBe(false);
    expect(bankAccountSchema.safeParse({ ...base, holderDocument: "123" }).success).toBe(false);
  });
  it("los correos escapan HTML y formatean pesos", () => {
    expect(esc('<img src=x onerror="a">')).not.toContain("<");
    expect(money(1234.5).replace(/[ .,]/g, "")).toBe("RD$123450"); // independiente del locale del sistema
  });
});
