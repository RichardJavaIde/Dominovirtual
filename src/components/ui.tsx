/**
 * Componentes base de la UI móvil. Sin estado: sirven tanto en Server como en Client Components.
 * Regla móvil: todo lo tocable mide al menos 44 px de alto.
 */
import type { ComponentProps, ReactNode } from "react";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

type Variant = "primary" | "secondary" | "danger" | "ghost";
const VARIANTS: Record<Variant, string> = {
  primary: "bg-gold text-felt-950 hover:bg-gold-dark active:bg-gold-dark font-semibold",
  secondary: "bg-felt-700 text-ivory hover:bg-felt-800 active:bg-felt-800",
  danger: "bg-danger text-felt-950 hover:opacity-90 active:opacity-90 font-semibold",
  ghost: "bg-transparent text-ivory-dim hover:bg-felt-800 active:bg-felt-800",
};

export function Button({
  variant = "primary",
  full,
  className,
  ...props
}: ComponentProps<"button"> & { variant?: Variant; full?: boolean }) {
  return (
    <button
      {...props}
      className={cx(
        "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 text-base transition-colors",
        "disabled:cursor-not-allowed disabled:opacity-50",
        VARIANTS[variant],
        full && "w-full",
        className,
      )}
    />
  );
}

export function Card({ className, ...props }: ComponentProps<"section">) {
  return <section {...props} className={cx("rounded-2xl border border-felt-700 bg-felt-900 p-4 shadow-sm", className)} />;
}

export function Input({ label, error, className, id, ...props }: ComponentProps<"input"> & { label?: string; error?: string }) {
  return (
    <label className="block text-sm text-ivory-dim" htmlFor={id}>
      {label}
      <input
        id={id}
        {...props}
        className={cx(
          "mt-1 block min-h-11 w-full rounded-xl border bg-felt-950 px-3 text-base text-ivory placeholder:text-ivory-dim/60",
          "focus:border-gold focus:outline-none",
          error ? "border-danger" : "border-felt-700",
          className,
        )}
      />
      {error && <span className="mt-1 block text-danger">{error}</span>}
    </label>
  );
}

type Tone = "neutral" | "ok" | "warn" | "danger";
const TONES: Record<Tone, string> = {
  neutral: "bg-felt-700 text-ivory",
  ok: "bg-ok/20 text-ok",
  warn: "bg-gold/20 text-gold",
  danger: "bg-danger/20 text-danger",
};
export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={cx("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium", TONES[tone])}>{children}</span>;
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      role="status"
      aria-label="Cargando"
      className={cx("inline-block size-5 animate-spin rounded-full border-2 border-ivory-dim border-t-gold", className)}
    />
  );
}
