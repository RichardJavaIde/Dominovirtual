"use client";

import { useEffect, useState } from "react";

/**
 * Milisegundos que faltan para `deadline` (hora del servidor), o null si no hay plazo.
 * `serverTime` es la hora del servidor cuando llegó ese dato: así no depende del reloj del teléfono.
 * Solo se actualiza desde temporizadores (no al renderizar).
 */
export function useCountdown(deadline: number | null, serverTime: number, everyMs = 250): number | null {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    if (deadline === null) return;
    const received = Date.now();
    const tick = () => setLeft(Math.max(0, deadline - (serverTime + (Date.now() - received))));
    const first = setTimeout(tick, 0);
    const every = setInterval(tick, everyMs);
    return () => {
      clearTimeout(first);
      clearInterval(every);
    };
  }, [deadline, serverTime, everyMs]);
  return deadline === null ? null : left;
}
