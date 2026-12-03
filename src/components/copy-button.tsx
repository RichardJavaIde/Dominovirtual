"use client";

import { useState } from "react";

/** Copia un texto al portapapeles (útil para el número de cuenta) y avisa con "Copiado". */
export function CopyButton({ text, label = "Copiar" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {
          /* sin permiso de portapapeles: el usuario aún puede seleccionar el texto a mano */
        }
      }}
      className="min-h-11 rounded-lg px-3 text-sm text-gold hover:bg-felt-800"
    >
      {done ? "Copiado ✓" : label}
    </button>
  );
}
