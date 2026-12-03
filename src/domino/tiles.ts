/**
 * Fichas, barajado y reparto. Módulo puro: no depende de Prisma, Socket.io ni React.
 */

/** Una ficha [a, b]. Se identifica por su clave normalizada ("2-5"), sin importar el orden. */
export type Tile = readonly [number, number];

/** Generador de números en [0, 1). Se inyecta para poder usar semillas en los tests. */
export type Rng = () => number;

export const MAX_PIP = 6;
export const TILES_PER_HAND = 7;
export const TOTAL_TILES = 28;

export function tileKey(t: Tile): string {
  return t[0] <= t[1] ? `${t[0]}-${t[1]}` : `${t[1]}-${t[0]}`;
}

export const sameTile = (a: Tile, b: Tile) => tileKey(a) === tileKey(b);
export const isDouble = (t: Tile) => t[0] === t[1];
export const pips = (t: Tile) => t[0] + t[1];
export const hasNumber = (t: Tile, n: number) => t[0] === n || t[1] === n;

/** Las 28 fichas del doble 6: de [0,0] a [6,6]. */
export function createTileSet(): Tile[] {
  const tiles: Tile[] = [];
  for (let a = 0; a <= MAX_PIP; a++) {
    for (let b = a; b <= MAX_PIP; b++) tiles.push([a, b]);
  }
  return tiles;
}

/** RNG por defecto: criptográfico (el reparto no debe ser predecible). */
export const defaultRng: Rng = () => {
  const buf = new Uint32Array(1);
  globalThis.crypto.getRandomValues(buf);
  return buf[0] / 2 ** 32;
};

/** RNG con semilla (mulberry32) para tests reproducibles. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher-Yates: devuelve una copia barajada. */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Reparte 7 fichas a cada jugador. Lo que sobra es el pozo
 * (2 jugadores: 14 fichas; 4 jugadores: 0).
 */
export function dealHands(numPlayers: 2 | 4, rng: Rng): { hands: Tile[][]; boneyard: Tile[] } {
  const deck = shuffle(createTileSet(), rng);
  const hands: Tile[][] = [];
  for (let seat = 0; seat < numPlayers; seat++) {
    hands.push(deck.slice(seat * TILES_PER_HAND, (seat + 1) * TILES_PER_HAND));
  }
  return { hands, boneyard: deck.slice(numPlayers * TILES_PER_HAND) };
}
