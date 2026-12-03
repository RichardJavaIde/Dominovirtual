"use client";

import { useEffect, useState } from "react";

/** Caja de búsqueda con botón para borrar. Reutilizable en cualquier lista. */
export function SearchBar({ value, onChange, placeholder, label }: { value: string; onChange: (v: string) => void; placeholder: string; label: string }) {
  return (
    <div className="relative">
      <input
        type="search"
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        maxLength={60}
        enterKeyHint="search"
        className="block min-h-11 w-full rounded-xl border border-felt-700 bg-felt-950 pl-10 pr-10 text-base text-ivory placeholder:text-ivory-dim/60 focus:border-gold focus:outline-none [&::-webkit-search-cancel-button]:hidden"
      />
      <span aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ivory-dim">
        🔍
      </span>
      {value && (
        <button type="button" aria-label="Borrar búsqueda" onClick={() => onChange("")} className="absolute right-0 top-0 flex size-11 items-center justify-center text-ivory-dim">
          ✕
        </button>
      )}
    </div>
  );
}

/** Opciones en varias líneas: todas visibles a la vez, sin tener que deslizar. */
export function FilterChips<T extends string>({ label, options, value, onChange }: { label: string; options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={`min-h-11 rounded-full border px-4 text-sm ${value === o.value ? "border-gold bg-gold/15 font-semibold text-gold" : "border-felt-700 text-ivory-dim"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Devuelve el valor tras `ms` sin cambios: así no se consulta el servidor en cada tecla. */
export function useDebounced<T>(value: T, ms = 400): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}
