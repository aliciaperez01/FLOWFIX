import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

/* Origen de Supabase (Auth, datos y fotos firmadas). Si falta la variable en build, se omite sin romper. */
function supabaseOrigin(): string {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").origin;
  } catch {
    return "";
  }
}

/* CSP sin nonce (ARCHITECTURE §5.1): el nonce es incompatible con PPR (cacheComponents + partialPrefetching). */
function contentSecurityPolicy(): string {
  const supabase = supabaseOrigin();
  const extra = supabase ? ` ${supabase}` : "";
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${isProd ? "" : " 'unsafe-eval'"}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob:${extra}`,
    `connect-src 'self'${extra}`,
    "font-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isProd ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy() },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
          },
        ],
      },
    ];
  },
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
