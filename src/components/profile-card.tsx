"use client";

import { Badge, Card } from "./ui";
import { useUser } from "./user-provider";

export function ProfileCard() {
  const user = useUser();
  return (
    <Card className="flex items-center gap-4">
      {/* eslint-disable-next-line @next/next/no-img-element -- avatar externo de Google, sin optimizar */}
      {user.image ? <img src={user.image} alt="" className="size-14 rounded-full" referrerPolicy="no-referrer" /> : <div className="size-14 rounded-full bg-felt-700" />}
      <div className="min-w-0">
        <p className="truncate text-lg font-semibold">{user.name}</p>
        {user.role === "ADMIN" && <Badge tone="warn">Administrador</Badge>}
      </div>
    </Card>
  );
}
