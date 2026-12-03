import Link from "next/link";
import { Suspense } from "react";
import { CreateRoomForm } from "@/components/create-room-form";
import { Spinner } from "@/components/ui";
import { getConfig } from "@/server/ledger";

async function Content() {
  const cfg = await getConfig();
  return (
    <CreateRoomForm
      limits={{ houseMin: cfg.houseMinBet.toString(), houseMax: cfg.houseMaxBet.toString(), pvpMin: cfg.pvpMinBet.toString(), feePercent: cfg.pvpFeePercent.toString() }}
    />
  );
}

export default function Page() {
  return (
    <div className="space-y-4">
      <div>
        <Link href="/play" className="inline-block min-h-11 py-3 text-sm text-gold">
          ← Salas
        </Link>
        <h1 className="text-xl font-bold">Crear partida</h1>
      </div>
      <Suspense fallback={<Spinner className="mx-auto mt-8 block size-8" />}>
        <Content />
      </Suspense>
    </div>
  );
}
