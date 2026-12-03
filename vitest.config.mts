import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  // Las pruebas con BD real (Neon) hacen muchas consultas remotas: 5 s por defecto se queda corto.
  test: { exclude: ["node_modules/**", ".next/**"], testTimeout: 30_000, hookTimeout: 30_000 },
});
