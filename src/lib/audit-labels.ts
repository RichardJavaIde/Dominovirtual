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
  houseRtpPercent: "Retorno al jugador vs La Casa (%)",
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
