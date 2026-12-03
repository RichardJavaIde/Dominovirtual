"use client";

import Link from "next/link";
import { formatMoney } from "@/lib/format";
import { Badge, Card } from "./ui";
import { useUser } from "./user-provider";

const linkBase = "inline-flex min-h-11 flex-1 items-center justify-center rounded-xl px-4 font-semibold";

/** Saldo del usuario: total, parte retirable y bono (se juega pero no se retira) + accesos a recargar/retirar. */
export function BalanceCard({ withdraw = false }: { withdraw?: boolean }) {
  const { balance, bonusBalance } = useUser();
  const withdrawable = Math.max(0, Number(balance) - Number(bonusBalance));
  return (
    <Card>
      <p className="text-sm text-ivory-dim">Tu saldo</p>
      <p className="mt-1 text-3xl font-bold tabular-nums">{formatMoney(balance)}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Badge tone="ok">Retirable {formatMoney(withdrawable)}</Badge>
        {Number(bonusBalance) > 0 && <Badge tone="warn">Bono {formatMoney(bonusBalance)}</Badge>}
      </div>
      <div className="mt-4 flex gap-2">
        <Link href="/wallet/deposit" className={`${linkBase} bg-gold text-felt-950 active:bg-gold-dark`}>
          Recargar
        </Link>
        {withdraw && (
          <Link href="/wallet/withdraw" className={`${linkBase} bg-felt-700 text-ivory active:bg-felt-800`}>
            Retirar
          </Link>
        )}
      </div>
    </Card>
  );
}
