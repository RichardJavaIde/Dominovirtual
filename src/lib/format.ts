/** Utilidades de formato compartidas por la UI (se pueden usar en servidor y en cliente). */
const money = new Intl.NumberFormat("es-DO", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** "1250.5" → "RD$ 1,250.50". Los montos viajan como texto desde el servidor (nunca como float). */
export const formatMoney = (v: string | number) => `RD$ ${money.format(Number(v))}`;

const rtf = new Intl.RelativeTimeFormat("es", { numeric: "auto" });

/** ISO → "hace 5 minutos". Solo para el cliente (depende de la hora actual). */
export function timeAgo(iso: string, now = Date.now()): string {
  const sec = Math.round((new Date(iso).getTime() - now) / 1000);
  const abs = Math.abs(sec);
  if (abs < 60) return "ahora";
  if (abs < 3600) return rtf.format(Math.round(sec / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(sec / 3600), "hour");
  return rtf.format(Math.round(sec / 86400), "day");
}

/** ISO → "3 dic 2026, 9:40 a. m." (solo cliente). */
export const formatDateTime = (iso: string) => new Date(iso).toLocaleString("es-DO", { dateStyle: "medium", timeStyle: "short" });
