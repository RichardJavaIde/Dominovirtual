/** Textos en español para tipos y estados de la billetera (UI). */
export const TX_LABELS: Record<string, string> = {
  WELCOME_BONUS: "Bono de bienvenida",
  ADMIN_DEPOSIT: "Ajuste a tu favor",
  ADMIN_WITHDRAW: "Ajuste de la casa",
  BET_LOCK: "Apuesta",
  BET_WIN: "Premio",
  BET_REFUND: "Reembolso de apuesta",
  HOUSE_FEE: "Comisión de la casa",
  DEPOSIT: "Recarga",
  WITHDRAW_HOLD: "Retiro solicitado",
  WITHDRAW_RELEASE: "Retiro devuelto",
};

export const DEPOSIT_STATUS = {
  PENDING: { label: "En revisión", tone: "warn" },
  APPROVED: { label: "Aprobada", tone: "ok" },
  REJECTED: { label: "Rechazada", tone: "danger" },
} as const;

export const WITHDRAWAL_STATUS = {
  PENDING: { label: "Pendiente", tone: "warn" },
  PAID: { label: "Pagado", tone: "ok" },
  REJECTED: { label: "Rechazado", tone: "danger" },
  CANCELLED: { label: "Cancelado", tone: "neutral" },
} as const;

export const ACCOUNT_TYPES = { SAVINGS: "Ahorros", CHECKING: "Corriente" } as const;
