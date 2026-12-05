"use client";

import { useEffect, useRef } from "react";
import type { PublicView } from "@/domino/view";
import { initSound, playSound, vibrate } from "@/lib/sound";

const TITLE_ALERT = "🎲 ¡Tu turno!";

/**
 * Sonidos y avisos de la partida a partir de lo que cambia en `view`:
 * ficha nueva en la mesa, nueva mano repartida, robar/pasar, tu turno (sonido + vibración + título de la pestaña).
 */
export function useGameSounds(view: PublicView, dealDelayMs: number, intro: boolean) {
  const started = useRef(false);
  const prev = useRef({ board: view.board.length, hand: view.handNumber, mine: view.myHand.length, turn: view.isMyTurn && view.handStatus === "playing", boneyard: view.boneyardCount, resultShown: false });
  const original = useRef<string | null>(null);

  // Inicio de la partida: la presentación y el reparto se programan en el reloj del audio, a la par de las animaciones.
  useEffect(() => {
    initSound();
    if (started.current || view.board.length > 0) return;
    started.current = true;
    if (intro) playSound("intro");
    playSound("deal", dealDelayMs);
    // solo al montar: es el primer reparto
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const p = prev.current;
    const myTurn = view.isMyTurn && view.handStatus === "playing";
    if (view.handNumber !== p.hand) playSound("deal");
    else if (view.board.length > p.board) playSound("place");
    else if (view.boneyardCount < p.boneyard) playSound("draw");
    if (myTurn && !p.turn) {
      playSound("turn");
      vibrate(60);
    }
    if (view.mustPass && myTurn) playSound("pass");
    // Terminó una mano (no la última: esa suena en la pantalla final).
    if (view.status === "between_hands" && view.handResult && !p.resultShown) {
      const w = view.handResult.winnerTeam;
      playSound(w === null ? "tie" : w === view.myTeam ? "win" : "lose");
    }
    prev.current = { board: view.board.length, hand: view.handNumber, mine: view.myHand.length, turn: myTurn, boneyard: view.boneyardCount, resultShown: view.status === "between_hands" && !!view.handResult };
  }, [view]);

  // Con la pestaña en segundo plano, el título avisa de que te toca.
  useEffect(() => {
    const myTurn = view.isMyTurn && view.handStatus === "playing";
    if (original.current === null) original.current = document.title;
    const apply = () => {
      document.title = myTurn && document.hidden ? TITLE_ALERT : (original.current ?? document.title);
    };
    apply();
    document.addEventListener("visibilitychange", apply);
    return () => document.removeEventListener("visibilitychange", apply);
  }, [view.isMyTurn, view.handStatus]);

  useEffect(
    () => () => {
      if (original.current !== null) document.title = original.current;
    },
    [],
  );
}
