/** Bancos más usados en República Dominicana. Agregar uno aquí lo habilita en toda la app. */
export const BANKS = [
  { code: "BANRESERVAS", name: "Banreservas" },
  { code: "POPULAR", name: "Banco Popular Dominicano" },
  { code: "BHD", name: "Banco BHD" },
  { code: "SCOTIABANK", name: "Scotiabank" },
  { code: "SANTA_CRUZ", name: "Banco Santa Cruz" },
] as const;

export const BANK_CODES = BANKS.map((b) => b.code) as [string, ...string[]];
export const bankName = (code: string) => BANKS.find((b) => b.code === code)?.name ?? code;
