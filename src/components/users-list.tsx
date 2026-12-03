"use client";

import { errorText, readApiError } from "@/lib/api-error";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { formatMoney } from "@/lib/format";
import type { UserListItem, UserRoleFilter } from "@/server/admin-users";
import type { Page } from "@/server/wallet-history";
import { FilterChips, SearchBar, useDebounced } from "./filters";
import { Badge, Button, Card, Spinner } from "./ui";

const ROLE_OPTIONS: { value: UserRoleFilter; label: string }[] = [
  { value: "all", label: "Todos" },
  { value: "admins", label: "Admins" },
  { value: "users", label: "Usuarios" },
];

export function UsersList() {
  const [text, setText] = useState("");
  const [role, setRole] = useState<UserRoleFilter>("all");
  const q = useDebounced(text.trim());
  return (
    <div className="space-y-3">
      <SearchBar label="Buscar usuarios" placeholder="Buscar por nombre o correo" value={text} onChange={setText} />
      <FilterChips label="Tipo de usuario" options={ROLE_OPTIONS} value={role} onChange={setRole} />
      {/* key: al cambiar un filtro la lista se monta de cero (otra consulta, otro cursor) */}
      <Results key={`${q}|${role}`} q={q} role={role} />
    </div>
  );
}

function Results({ q, role }: { q: string; role: UserRoleFilter }) {
  const [items, setItems] = useState<UserListItem[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchPage = useCallback(
    async (cursor?: string) => {
      const qs = new URLSearchParams({ role, ...(q ? { q } : {}), ...(cursor ? { cursor } : {}) });
      const r = await fetch(`/api/admin/users?${qs}`, { cache: "no-store" });
      if (!r.ok) throw new Error(await readApiError(r));
      return (await r.json()) as Page<UserListItem>;
    },
    [q, role],
  );

  useEffect(() => {
    let alive = true;
    fetchPage()
      .then((p) => {
        if (!alive) return;
        setItems(p.items);
        setNext(p.nextCursor);
      })
      .catch((e) => alive && setError(errorText(e)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [fetchPage]);

  async function loadMore() {
    if (!next) return;
    setLoading(true);
    setError("");
    try {
      const p = await fetchPage(next);
      setItems((prev) => [...prev, ...p.items]);
      setNext(p.nextCursor);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-2">
      {!loading && !error && items.length > 0 && (
        <p className="text-xs text-ivory-dim">
          Mostrando {items.length}
          {next ? " o más" : ""} usuario{items.length === 1 ? "" : "s"}
        </p>
      )}
      {items.length === 0 && !loading && !error && <p className="py-8 text-center text-sm text-ivory-dim">No hay usuarios con esos filtros</p>}
      {items.map((u) => (
        <Link key={u.id} href={`/admin/users/${u.id}`} className="block">
          <Card className="flex items-center justify-between gap-3 !p-3 active:bg-felt-800">
            <div className="min-w-0">
              <p className="truncate font-medium">{u.name ?? u.email}</p>
              {u.name && <p className="truncate text-xs text-ivory-dim">{u.email}</p>}
            </div>
            <div className="shrink-0 space-y-1 text-right">
              <p className="text-sm font-semibold tabular-nums">{formatMoney(u.balance)}</p>
              {u.role === "ADMIN" && <Badge tone="warn">Admin</Badge>}
            </div>
          </Card>
        </Link>
      ))}
      {error && (
        <p role="alert" className="text-center text-sm text-danger">
          {error}
        </p>
      )}
      {loading && <Spinner className="mx-auto my-4 block" />}
      {next && !loading && (
        <Button variant="secondary" full onClick={() => void loadMore()}>
          Cargar más
        </Button>
      )}
    </div>
  );
}
