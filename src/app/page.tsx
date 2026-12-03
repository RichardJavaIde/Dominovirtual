import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Button, Card, Spinner } from "@/components/ui";
import { auth, signIn } from "@/lib/auth";

// Con cacheComponents, todo lo que lee la sesión (cookies) debe ir dentro de <Suspense>.
async function Entry() {
  await connection();
  const session = await auth();
  if (session?.user?.id) redirect("/play");

  return (
    <Card className="w-full max-w-sm text-center">
      <p className="mb-6 text-ivory-dim">Juega dominó con tus amigos y apuesta con créditos.</p>
      <form
        action={async () => {
          "use server";
          await signIn("google", { redirectTo: "/play" });
        }}
      >
        <Button full type="submit">
          Entrar con Google
        </Button>
      </form>
    </Card>
  );
}

export default function Home() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 p-6 pt-[max(1.5rem,env(safe-area-inset-top))]">
      <h1 className="text-5xl font-bold tracking-wide text-gold">Dominó</h1>
      <Suspense fallback={<Spinner className="size-8" />}>
        <Entry />
      </Suspense>
    </main>
  );
}
