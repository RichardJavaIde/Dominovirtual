/**
 * Línea de tiempo de la presentación de inicio (ms desde que aparece). La comparten el servidor (nadie juega antes de que
 * termine), la pantalla (animaciones) y el sonido (para que todo suene exactamente cuando se ve).
 */
export const INTRO = {
  vsAt: 900, // aparece "VS"
  potAt: 1500, // aparece el pozo
  countAt: [2400, 3400, 4400] as const, // 3 · 2 · 1
  goAt: 5400, // "¡A jugar!"
  totalMs: 6000, // la presentación se retira
  /** Cuándo empieza a caer el reparto (las fichas empiezan a moverse mientras se retira la presentación). */
  dealAt: 5300,
  /** Margen que el servidor suma para que nadie pueda jugar antes de que se vea el tablero. */
  serverGraceMs: 400,
} as const;

/** Qué tarda en llegar la última ficha al tablero tras `dealAt`, para sincronizar el sonido del reparto. */
export const DEAL_STEP_MS = 90;
export const DEAL_LAND_MS = 400;
