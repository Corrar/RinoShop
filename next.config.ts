import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

/**
 * Política de conteúdo: só carrega scripts/estilos do próprio site; imagens podem vir
 * de https (Vercel Blob, logos) e data/blob (prévia de upload). Nada pode embutir o
 * site em iframe (clickjacking) nem enviar formulários para fora.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src 'self'${isDev ? " ws: wss:" : ""}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ...(isDev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]),
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Otimizador de imagens só para os nossos arquivos (uploads e imagens importadas no código).
  // Links de outros sites não passam por aqui: o servidor não vira proxy de imagem aberto.
  images: {
    localPatterns: [
      { pathname: "/api/uploads/**", search: "" },
      { pathname: "/_next/static/media/**", search: "" },
    ],
    remotePatterns: [{ protocol: "https", hostname: "*.public.blob.vercel-storage.com", pathname: "/uploads/**", search: "" }],
    qualities: [75],
    formats: ["image/webp"],
    // uploads têm nome único (uuid) e nunca mudam
    minimumCacheTTL: 60 * 60 * 24 * 30,
  },
  // imagens de compartilhamento leem fontes e emojis do disco
  outputFileTracingIncludes: {
    "/opengraph-image": ["./src/assets/og/**", "./public/emoji/**", "./public/icons/icon-192.png"],
    "/**/opengraph-image": ["./src/assets/og/**", "./public/emoji/**", "./public/icons/icon-192.png"],
    "/og/**": ["./src/assets/og/**", "./public/emoji/**", "./public/icons/icon-192.png"],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  experimental: {
    serverActions: { bodySizeLimit: "6mb" },
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      {
        // service worker: sempre a versão mais nova, só pode agir no próprio site
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
};

export default nextConfig;
