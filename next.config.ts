import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // Hosts desde los que se permite abrir el servidor de desarrollo (túnel de Cloudflare para las pruebas con amigos).
  allowedDevOrigins: ["domino.devfitt.com"],
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
