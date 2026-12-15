import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: false,
    /* Fotos de la intervención (RN-11): la acción acepta hasta 8 MB; 9 MB de cuerpo dejan margen a la cabecera multipart para que el error de tamaño sea siempre el nuestro (por defecto 1 MB). */
    serverActions: {
      bodySizeLimit: "9mb",
    },
  },
  cacheComponents: true,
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
