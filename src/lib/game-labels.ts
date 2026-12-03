/** Nombres en español de las opciones de partida (sirve en servidor y en navegador). */
export const FORMAT_LABELS: Record<string, string> = { ONE_V_ONE: "1 vs 1", TWO_V_TWO: "2 vs 2" };
export const RULE_LABELS: Record<string, string> = { DRAW: "Con pozo", BLOCK: "Sin pozo" };
export const RULE_HELP: Record<string, string> = {
  DRAW: "Si no tienes ficha, robas del pozo",
  BLOCK: "Si no tienes ficha, pasas (estilo dominicano)",
};
export const TARGET_LABELS: Record<string, string> = {
  ONE_HAND: "Una mano",
  BEST_OF_3: "Mejor de 3",
  POINTS_100: "100 puntos",
  POINTS_200: "200 puntos",
};
export const TARGET_HELP: Record<string, string> = {
  ONE_HAND: "Se decide en una sola mano: rápida",
  BEST_OF_3: "Gana quien consiga 2 manos primero",
  POINTS_100: "Gana el primero en llegar a 100 puntos",
  POINTS_200: "Gana el primero en llegar a 200 puntos: partida larga",
};
