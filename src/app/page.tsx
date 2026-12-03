import { Suspense } from "react";
import { connection } from "next/server";
import { auth, signIn, signOut } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

// Con cacheComponents, todo lo que lee la sesión (cookies) debe ir dentro de <Suspense>.
async function UserPanel() {
  await connection(); // marca el componente como dinámico (depende de la sesión)
  const session = await auth();
  const user = session?.user?.id
    ? await prisma.user.findUnique({ where: { id: session.user.id } })
    : null;

  return user ? (
    <>
      <p>
        Hola, {user.name} ({user.role})
      </p>
      <p className="text-xl">Créditos: {user.balance.toString()}</p>
      <form
        action={async () => {
          "use server";
          await signOut();
        }}
      >
        <button className="rounded bg-gray-700 px-4 py-2 text-white">Salir</button>
      </form>
    </>
  ) : (
    <form
      action={async () => {
        "use server";
        await signIn("google");
      }}
    >
      <button className="rounded bg-blue-600 px-4 py-2 text-white">Entrar con Google</button>
    </form>
  );
}

export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-6">
      <h1 className="text-3xl font-bold">Dominó</h1>
      <Suspense fallback={<p>Cargando…</p>}>
        <UserPanel />
      </Suspense>
    </main>
  );
}
