import { type HandState, NO_BONUSES } from "./game";
import type { Tile } from "./tiles";

/** Construye una mano a medida para tests de reglas concretas. */
export function makeHand(opts: Partial<HandState> & { hands: Tile[][] }): HandState {
  return {
    numPlayers: opts.hands.length as 2 | 4,
    rule: "BLOCK",
    bonuses: NO_BONUSES,
    boneyard: [],
    board: [],
    leftPlays: 0,
    turn: 0,
    starter: 0,
    openingTile: null,
    lastPlaySeat: null,
    consecutivePasses: 0,
    passesSinceLastPlay: 0,
    passes: [],
    bonusEvents: [],
    status: "playing",
    result: null,
    ...opts,
  };
}
