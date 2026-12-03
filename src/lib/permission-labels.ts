/** Qué significa cada permiso, en palabras claras (pantalla de accesos). */
export const PERMISSION_INFO: Record<string, { label: string; help: string }> = {
  REVIEW_DEPOSITS: { label: "Atender recargas", help: "Aprobar o rechazar comprobantes y acreditar créditos" },
  REVIEW_WITHDRAWALS: { label: "Atender retiros", help: "Marcar retiros como pagados o rechazarlos" },
  MANAGE_CREDITS: { label: "Ajustar créditos", help: "Sumar o restar créditos a mano a un usuario" },
  MANAGE_BANK_ACCOUNTS: { label: "Cuentas de la plataforma", help: "Crear, editar y activar las cuentas donde transfieren" },
  MANAGE_CONFIG: { label: "Configuración", help: "Cambiar límites, comisiones, tiempos y bonos" },
  VIEW_METRICS: { label: "Ver métricas", help: "Ver los números de la plataforma" },
  MANAGE_ADMINS: { label: "Gestionar accesos", help: "Hacer admin a alguien, cambiar permisos y ver la auditoría" },
};
