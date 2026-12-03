/**
 * Control del porcentaje de La Casa (RTP).
 *
 * `houseRtpPercent` = % de partidas que deberían ganar los jugadores contra La Casa.
 * Antes de cada partida PvE se decide en qué modo juega el bot:
 *  - 'LOSE' (cupo del jugador): juega sin optimizar.
 *  - 'WIN'  (cupo de La Casa): juega óptimo.
 * Como el reparto también pesa, el modo no garantiza el resultado; por eso se corrige con
 * el historial reciente: si los jugadores ganaron de más, sube la probabilidad de 'WIN', y viceversa.
 */
import type { BotMode } from "./bot";
import { type Rng, defaultRng } from "./tiles";

export interface QuotaInput {
  /** % objetivo de victorias del jugador (0-100), de SystemConfig. */
  rtpPercent: number;
  /** Resultados recientes decididos (true = ganó el jugador), del más viejo al más nuevo. */
  recent: boolean[];
  /** Cuántas partidas recientes mirar. */
  window?: number;
  rng?: Rng;
}

const MIN_SAMPLE = 10;

/** Probabilidad de asignar el modo 'LOSE' (cupo del jugador) a la próxima partida. */
export function playerSlotProbability({ rtpPercent, recent, window = 50 }: QuotaInput): number {
  const target = Math.min(Math.max(rtpPercent / 100, 0), 1);
  const sample = recent.slice(-window);
  if (sample.length < MIN_SAMPLE) return target;
  const actual = sample.filter(Boolean).length / sample.length;
  // corrección proporcional: si el jugador va por encima del objetivo, baja la probabilidad
  const corrected = target + (target - actual);
  return Math.min(Math.max(corrected, 0.05), 0.95);
}

export function decideHouseMode(input: QuotaInput): BotMode {
  const rng = input.rng ?? defaultRng;
  return rng() < playerSlotProbability(input) ? "LOSE" : "WIN";
}
