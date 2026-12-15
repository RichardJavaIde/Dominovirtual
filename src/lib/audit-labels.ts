/** Nombres legibles de las acciones que quedan en la auditoría. */
export const AUDIT_LABELS: Record<string, string> = {
  DEPOSIT_APPROVED: "Recarga aprobada",
  DEPOSIT_REJECTED: "Recarga rechazada",
  WITHDRAWAL_PAID: "Retiro pagado",
  WITHDRAWAL_REJECTED: "Retiro rechazado",
  PLATFORM_ACCOUNT_CREATED: "Cuenta de plataforma creada",
  PLATFORM_ACCOUNT_UPDATED: "Cuenta de plataforma editada",
  ADMIN_DEPOSIT: "Créditos sumados a mano",
  ADMIN_WITHDRAW: "Créditos descontados a mano",
  ADMIN_ACCESS_CHANGED: "Permisos de admin cambiados",
  CONFIG_UPDATED: "Configuración cambiada",
  SYSTEM_ERROR: "⚠️ Error del sistema",
};

/** Etiquetas de los campos de configuración (pantalla y auditoría). */
export const CONFIG_LABELS: Record<string, string> = {
  houseRtpPercent: "Partidas que gana el jugador vs La Casa (%)",
  pvpFeePercent: "Comisión PvP (%)",
  disconnectTimeoutSec: "Espera por desconexión (s)",
  turnTimeoutSec: "Tiempo por turno (s, 0 = sin límite)",
  houseMinBet: "Apuesta mínima vs La Casa",
  houseMaxBet: "Apuesta máxima vs La Casa",
  pvpMinBet: "Apuesta mínima PvP",
  welcomeBonus: "Bono de bienvenida",
  minDeposit: "Recarga mínima",
  maxDeposit: "Recarga máxima",
  maxPendingDeposits: "Recargas pendientes por usuario",
  minWithdrawal: "Retiro mínimo",
  maxWithdrawalPerRequest: "Retiro máximo por solicitud",
  maxWithdrawalPerDay: "Retiro máximo por día",
  withdrawRequiresDeposit: "Exigir una recarga aprobada para retirar",
};

/** Explicaciones cortas que se muestran bajo algunos campos de configuración. */
export const CONFIG_HELP: Record<string, string> = {
  houseRtpPercent:
    "Es el % de partidas contra La Casa que deberían ganar los jugadores (no el % del dinero devuelto). Antes de cada partida La Casa elige jugar «flojo» (deja ganar) con esa probabilidad, o jugar «fuerte» en el resto. " +
    "Se corrige con las últimas 50 partidas de todos los jugadores (con menos de 10 usa el valor tal cual). No garantiza el resultado: el reparto también pesa. " +
    "Como el que gana cobra el doble de su apuesta, con 40 % el jugador recupera en promedio el 80 % de lo que apuesta (0,40 × 2) y La Casa se queda con el 20 %.",
};

/** Filtros de la auditoría por tipo de acción (se usan en pantalla y en el servidor). */
export const AUDIT_TYPES = {
  all: { label: "Todo", actions: [] as string[] },
  deposits: { label: "Recargas", actions: ["DEPOSIT_APPROVED", "DEPOSIT_REJECTED"] },
  withdrawals: { label: "Retiros", actions: ["WITHDRAWAL_PAID", "WITHDRAWAL_REJECTED"] },
  credits: { label: "Créditos manuales", actions: ["ADMIN_DEPOSIT", "ADMIN_WITHDRAW"] },
  access: { label: "Permisos", actions: ["ADMIN_ACCESS_CHANGED"] },
  config: { label: "Configuración", actions: ["CONFIG_UPDATED"] },
  errors: { label: "Errores del sistema", actions: ["SYSTEM_ERROR"] },
  accounts: { label: "Cuentas", actions: ["PLATFORM_ACCOUNT_CREATED", "PLATFORM_ACCOUNT_UPDATED"] },
} as const;
export type AuditType = keyof typeof AUDIT_TYPES;

export { DATE_RANGES as AUDIT_RANGES, type DateRange as AuditRange } from "./date-range";
