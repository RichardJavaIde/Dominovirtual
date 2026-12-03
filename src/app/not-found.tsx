import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
      <span className="text-5xl" aria-hidden>
        🀄
      </span>
      <h1 className="text-xl font-bold">Esta página no existe</h1>
      <p className="text-sm text-ivory-dim">Puede que el enlace esté mal escrito o que ya no exista.</p>
      <Link href="/play" className="flex min-h-11 w-full items-center justify-center rounded-xl bg-gold px-5 font-semibold text-felt-950 active:bg-gold-dark">
        Ir al lobby
      </Link>
    </main>
  );
}
