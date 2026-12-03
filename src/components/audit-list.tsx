"use client";

import { errorText, readApiError } from "@/lib/api-error";
import { useCallback, useEffect, useState } from "react";
import { AUDIT_LABELS, AUDIT_RANGES, AUDIT_TYPES, CONFIG_LABELS, type AuditRange, type AuditType } from "@/lib/audit-labels";
import { formatDateTime } from "@/lib/format";
import type { AuditItem } from "@/server/admin-control";
import type { Page } from "@/server/wallet-history";
import { FilterChips, SearchBar, useDebounced } from "./filters";
import { Button, Card, Spinner } from "./ui";

const TYPE_OPTIONS = (Object.keys(AUDIT_TYPES) as AuditType[]).map((k) => ({ value: k, label: AUDIT_TYPES[k].label }));
const RANGE_OPTIONS = (Object.keys(AUDIT_RANGES) as AuditRange[]).map((k) => ({ value: k, label: AUDIT_RANGES[k] }));

/** Sustituye nombres técnicos de campos de configuración por sus etiquetas. */
const prettyLine = (line: string) => {
  const i = line.indexOf(":");
  const key = line.slice(0, i);
  return CONFIG_LABELS[key] ? `${CONFIG_LABELS[key]}${line.slice(i)}` : line;
};

export function AuditList({ initialQuery = "" }: { initialQuery?: string }) {
  const [text, setText] = useState(initialQuery);
  const [type, setType] = useState<AuditType>("all");
  const [range, setRange] = useState<AuditRange>("all");
  const q = useDebounced(text.trim());
  const filtered = text !== "" || type !== "all" || range !== "all";

  return (
    <div className="space-y-3">
      <SearchBar label="Buscar en la auditoría" placeholder="Buscar por nombre, correo o código" value={text} onChange={setText} />
      <FilterChips label="Tipo de acción" options={TYPE_OPTIONS} value={type} onChange={setType} />
      <FilterChips label="Fecha" options={RANGE_OPTIONS} value={range} onChange={setRange} />
      {filtered && (
        <button
          type="button"
          className="min-h-11 text-sm text-gold"
          onClick={() => {
            setText("");
            setType("all");
            setRange("all");
          }}
        >
          Limpiar filtros
        </button>
      )}
      {/* key: al cambiar un filtro la lista se monta de cero (otra consulta, otro cursor) */}
      <Results key={`${q}|${type}|${range}`} q={q} type={type} range={range} filtered={filtered} />
    </div>
  );
}

function Results({ q, type, range, filtered }: { q: string; type: AuditType; range: AuditRange; filtered: boolean }) {
  const [items, setItems] = useState<AuditItem[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchPage = useCallback(
    async (cursor?: string) => {
      const qs = new URLSearchParams({ type, range });
      if (q) qs.set("q", q);
      if (cursor) qs.set("cursor", cursor);
      const r = await fetch(`/api/admin/audit?${qs}`, { cache: "no-store" });
      if (!r.ok) throw new Error(await readApiError(r));
      return (await r.json()) as Page<AuditItem>;
    },
    [q, type, range],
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
          {next ? " o más" : ""} resultado{items.length === 1 ? "" : "s"}
        </p>
      )}
      {items.length === 0 && !loading && !error && (
        <p className="py-8 text-center text-sm text-ivory-dim">{filtered ? "No hay resultados con esos filtros" : "Todavía no hay movimientos registrados"}</p>
      )}
      {items.map((a) => (
        <Card key={a.id} className="space-y-1 !p-3">
          <p className="font-medium">{AUDIT_LABELS[a.action] ?? a.action}</p>
          <p className="text-xs text-ivory-dim">
            {a.actor} · {formatDateTime(a.createdAt)}
          </p>
          {a.target && <p className="text-sm">Afectó a: {a.target}</p>}
          {a.details.map((d, i) => (
            <p key={i} className="break-words text-sm text-ivory-dim">
              {prettyLine(d)}
            </p>
          ))}
        </Card>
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
