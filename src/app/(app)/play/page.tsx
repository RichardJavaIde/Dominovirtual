import { BalanceCard } from "@/components/balance-card";
import { Lobby } from "@/components/lobby";

export default function PlayPage() {
  return (
    <div className="space-y-4">
      <BalanceCard />
      <Lobby />
    </div>
  );
}
