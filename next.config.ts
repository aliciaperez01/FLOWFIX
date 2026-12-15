import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: false,
    /* Fotos de la intervención (RN-11): la acción acepta hasta 4 MB por foto; 4,5 MB de cuerpo (máximo de Vercel) dejan margen a la cabecera multipart para que el error de tamaño sea siempre el nuestro (por defecto 1 MB). */
    serverActions: {
      bodySizeLimit: "4.5mb",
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
