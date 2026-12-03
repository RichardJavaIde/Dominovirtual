import { describe, expect, it } from "vitest";
import { esc } from "./mailer";
import { toPlainText } from "./notify";

describe("toPlainText (bandeja)", () => {
  it("quita las etiquetas HTML propias de la plantilla", () => {
    expect(toPlainText("Se acreditaron <b>RD$ 450.00</b> a tu cuenta.")).toBe("Se acreditaron RD$ 450.00 a tu cuenta.");
    expect(toPlainText('Revísala en <a href="https://x.com/admin">el panel</a>.')).toBe("Revísala en el panel.");
  });

  it("el texto del usuario (escapado) vuelve a ser texto, no etiquetas", () => {
    const html = `Motivo: ${esc("Foto <b>borrosa</b> & oscura")}`;
    expect(toPlainText(html)).toBe("Motivo: Foto <b>borrosa</b> & oscura");
  });
});
