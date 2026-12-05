/**
 * Sonidos y vibración del juego, generados con Web Audio (sin archivos de audio que descargar).
 * Solo funciona en el navegador; en el servidor todo son funciones vacías. El silencio se recuerda en este dispositivo.
 */
import { useSyncExternalStore } from "react";
import { DEAL_LAND_MS, DEAL_STEP_MS, INTRO } from "./game-intro";

export type SoundName = "intro" | "place" | "deal" | "draw" | "pass" | "turn" | "win" | "lose" | "tie";

const KEY = "domino:muted";
const listeners = new Set<() => void>();
let ctx: AudioContext | null = null;
let hooked = false;

const browser = () => typeof window !== "undefined";

export function isMuted(): boolean {
  if (!browser()) return true;
  try {
    return window.localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function setMuted(muted: boolean) {
  try {
    window.localStorage.setItem(KEY, muted ? "1" : "0");
  } catch {
    /* modo privado: solo se pierde la preferencia */
  }
  listeners.forEach((l) => l());
}

/** Estado reactivo del silencio (para el botón del menú). */
export function useMuted(): boolean {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      window.addEventListener("storage", cb);
      return () => {
        listeners.delete(cb);
        window.removeEventListener("storage", cb);
      };
    },
    isMuted,
    () => true,
  );
}

/** iOS/Safari solo deja sonar el audio después de un toque del usuario: se "despierta" con el primero. */
function audio(): AudioContext | null {
  if (!browser()) return null;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === "suspended") void ctx.resume().catch(() => {});
  return ctx;
}

/** Llamar una vez al montar la partida: engancha el primer toque para activar el audio. */
export function initSound(): void {
  if (!browser() || hooked) return;
  hooked = true;
  const unlock = () => void audio();
  window.addEventListener("pointerdown", unlock, { passive: true });
  window.addEventListener("keydown", unlock, { passive: true });
}

function tone(c: AudioContext, freq: number, at: number, dur: number, opts: { type?: OscillatorType; gain?: number; to?: number } = {}) {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = opts.type ?? "sine";
  o.frequency.setValueAtTime(freq, at);
  if (opts.to) o.frequency.exponentialRampToValueAtTime(opts.to, at + dur);
  const peak = opts.gain ?? 0.2;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(c.destination);
  o.start(at);
  o.stop(at + dur + 0.02);
}

/** Golpe seco de ficha sobre la mesa: un ruido muy corto + un "toc" grave. */
function clack(c: AudioContext, at: number, strength = 1) {
  const len = Math.floor(c.sampleRate * 0.04);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  const src = c.createBufferSource();
  const filter = c.createBiquadFilter();
  const g = c.createGain();
  src.buffer = buf;
  filter.type = "bandpass";
  filter.frequency.value = 1800;
  g.gain.value = 0.5 * strength;
  src.connect(filter).connect(g).connect(c.destination);
  src.start(at);
  tone(c, 170, at, 0.07, { type: "triangle", gain: 0.25 * strength, to: 90 });
}

/** `delayMs`: cuándo debe sonar a partir de ahora (se programa en el reloj del audio, que no se atrasa como un setTimeout). */
export function playSound(name: SoundName, delayMs = 0) {
  if (isMuted()) return;
  const c = audio();
  if (!c) return;
  const t = c.currentTime + 0.02 + delayMs / 1000;
  switch (name) {
    case "place":
      clack(c, t);
      break;
    case "deal":
      // Un clac por ficha, justo cuando cada una llega a su sitio (mismo ritmo que la animación del reparto).
      for (let i = 0; i < 7; i++) clack(c, t + (DEAL_LAND_MS + i * DEAL_STEP_MS) / 1000, 0.5);
      break;
    case "intro": {
      const at = (ms: number) => t + ms / 1000;
      // barrido brillante al abrir la mesa
      [392, 523, 659, 784].forEach((fr, i) => tone(c, fr, at(i * 110), 0.5, { type: "triangle", gain: 0.1 }));
      tone(c, 80, at(INTRO.vsAt), 0.7, { type: "sine", gain: 0.35, to: 45 }); // golpe grave del VS
      clack(c, at(INTRO.vsAt), 1.2);
      [1568, 2093].forEach((fr, i) => tone(c, fr, at(INTRO.potAt + i * 90), 0.5, { type: "sine", gain: 0.09 })); // monedas del pozo
      INTRO.countAt.forEach((ms, i) => tone(c, i === 2 ? 880 : 660, at(ms), 0.18, { type: "square", gain: 0.06 })); // 3 · 2 · 1
      [523, 659, 784, 1047].forEach((fr) => tone(c, fr, at(INTRO.goAt), 0.9, { type: "triangle", gain: 0.1 })); // ¡A jugar!
      break;
    }
    case "draw":
      clack(c, t, 0.6);
      tone(c, 520, t + 0.03, 0.06, { gain: 0.08 });
      break;
    case "pass":
      tone(c, 260, t, 0.12, { type: "square", gain: 0.07 });
      tone(c, 200, t + 0.13, 0.16, { type: "square", gain: 0.07 });
      break;
    case "turn":
      tone(c, 880, t, 0.18, { gain: 0.12 });
      tone(c, 1320, t + 0.1, 0.25, { gain: 0.09 });
      break;
    case "win":
      [523, 659, 784, 1047].forEach((f, i) => tone(c, f, t + i * 0.12, 0.35, { type: "triangle", gain: 0.18 }));
      tone(c, 1047, t + 0.5, 0.7, { type: "sine", gain: 0.14 });
      break;
    case "lose":
      [392, 330, 262].forEach((f, i) => tone(c, f, t + i * 0.18, 0.4, { type: "sine", gain: 0.16 }));
      break;
    case "tie":
      tone(c, 440, t, 0.2, { gain: 0.12 });
      tone(c, 440, t + 0.25, 0.2, { gain: 0.12 });
      break;
  }
}

/** Vibración corta (solo Android; el iPhone no la permite). Respeta el silencio. */
export function vibrate(pattern: number | number[]) {
  if (!browser() || isMuted()) return;
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* sin soporte */
  }
}
