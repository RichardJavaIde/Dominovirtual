import { describe, expect, it } from "vitest";
import { createMatch } from "./match";
import { getPublicView } from "./view";
import { seededRng } from "./tiles";

describe("vista pública", () => {
  it("no revela las fichas de los demás ni el pozo", () => {
    const m = createMatch({ numPlayers: 4, rule: "BLOCK", target: "ONE_HAND" }, seededRng(8));
    const view = getPublicView(m, 1);
    const json = JSON.stringify(view);

    expect(view.myHand).toEqual(m.hand.hands[1]);
    expect(view.tileCounts).toEqual([7, 7, 7, 7]);
    // al inicio solo deben aparecer mis fichas: ninguna ficha ajena en el JSON
    for (const seat of [0, 2, 3]) {
      for (const t of m.hand.hands[seat]) expect(json).not.toContain(JSON.stringify(t));
    }
    expect(Object.keys(view)).not.toContain("hands");
    expect(Object.keys(view)).not.toContain("boneyard");
    expect(view.handResult).toBeNull();
  });

  it("solo el jugador en turno recibe jugadas legales", () => {
    const m = createMatch({ numPlayers: 2, rule: "DRAW", target: "ONE_HAND" }, seededRng(4));
    const turn = m.hand.turn;
    expect(getPublicView(m, turn).moves.length).toBeGreaterThan(0);
    expect(getPublicView(m, 1 - turn).moves).toEqual([]);
  });

  it("DRAW muestra cuántas fichas hay en el pozo, BLOCK no", () => {
    const d = createMatch({ numPlayers: 2, rule: "DRAW", target: "ONE_HAND" }, seededRng(1));
    const b = createMatch({ numPlayers: 2, rule: "BLOCK", target: "ONE_HAND" }, seededRng(1));
    expect(getPublicView(d, 0).boneyardCount).toBe(14);
    expect(getPublicView(b, 0).boneyardCount).toBe(0);
  });
});

describe("anchor en la vista pública", () => {
  it("coincide con leftPlays y es el mismo para todos los asientos", () => {
    const m = createMatch({ numPlayers: 2, rule: "BLOCK", target: "ONE_HAND" }, seededRng(7));
    expect(getPublicView(m, 0).anchor).toBe(0);
    m.hand.leftPlays = 3;
    expect(getPublicView(m, 0).anchor).toBe(3);
    expect(getPublicView(m, 1).anchor).toBe(3);
  });
});
