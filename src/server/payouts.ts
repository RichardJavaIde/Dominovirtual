/**
 * Reparto del pozo en PvP: lógica pura con Decimal (sin base de datos).
 * Todo en céntimos exactos: nunca se crea ni se pierde un centavo.
 */
import { Prisma } from "@prisma/client";

const D = Prisma.Decimal;
type Decimal = Prisma.Decimal;

export const round2 = (x: Decimal) => x.toDecimalPlaces(2, D.ROUND_HALF_UP);
const floor2 = (x: Decimal) => x.toDecimalPlaces(2, D.ROUND_DOWN);

/** Comisión = pozo × % (redondeada a 2 decimales). */
export function computeFee(pot: Decimal, feePercent: Decimal): Decimal {
  return round2(pot.mul(feePercent).div(100));
}

export interface WinnerShare {
  gross: Decimal; // parte bruta del pozo
  fee: Decimal; // parte de la comisión que se le descuenta
  net: Decimal; // lo que realmente se queda
}

/** Divide `total` en `n` partes de 2 decimales; el sobrante de céntimos va al primero. */
export function splitEvenly(total: Decimal, n: number): Decimal[] {
  const base = floor2(total.div(n));
  const parts = Array.from({ length: n }, () => base);
  parts[0] = parts[0].plus(total.minus(base.mul(n)));
  return parts;
}

export function splitPvpPayout(pot: Decimal, feePercent: Decimal, winners: number) {
  const fee = computeFee(pot, feePercent);
  const grossParts = splitEvenly(pot, winners);
  const feeParts = splitEvenly(fee, winners);
  const shares: WinnerShare[] = grossParts.map((gross, i) => ({
    gross,
    fee: feeParts[i],
    net: gross.minus(feeParts[i]),
  }));
  return { fee, shares };
}
