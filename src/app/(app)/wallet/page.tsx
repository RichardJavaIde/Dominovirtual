import { BalanceCard } from "@/components/balance-card";
import { WalletHistory } from "@/components/wallet-history";

export default function WalletPage() {
  return (
    <div className="space-y-4">
      <BalanceCard withdraw />
      <WalletHistory />
    </div>
  );
}
