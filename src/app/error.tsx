"use client";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
      <span className="text-5xl" aria-hidden>
        🎲
      </span>
      <h1 className="text-xl font-bold">Algo salió mal</h1>
      <p className="text-sm text-ivory-dim">No fue tu culpa. Si estabas en una partida, sigue en la mesa. Intenta de nuevo.</p>
      <button type="button" onClick={reset} className="min-h-11 w-full rounded-xl bg-gold px-5 font-semibold text-felt-950 active:bg-gold-dark">
        Reintentar
      </button>
      <a href="/play" className="flex min-h-11 w-full items-center justify-center rounded-xl bg-felt-700 px-5 active:bg-felt-800">
        Ir al lobby
      </a>
    </main>
  );
}
