import type { NextConfig } from "next";
import { API_CSP } from "./src/lib/csp";
import { ourBlobHost } from "./src/lib/images";

const isDev = process.env.NODE_ENV !== "production";

/**
 * A CSP das páginas é montada por requisição em src/proxy.ts (com nonce). Aqui fica
 * só a das respostas que não são página (API, arquivos), que não executam nada.
 */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self), payment=(), usb=(self)" },
  // -allow-popups: a janela da Meta (Conectar WhatsApp) precisa responder para a página que a abriu
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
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
    // só o nosso store do Blob (o host sai do token no build); sem token, o curinga
    remotePatterns: [
      { protocol: "https", hostname: ourBlobHost() ?? "*.public.blob.vercel-storage.com", pathname: "/uploads/**", search: "" },
    ],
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
    // kit de divulgação (cartaz e imagem de status): fontes e logotipo junto da função
    "/api/painel/kit/[piece]": ["./src/assets/og/**", "./public/brand/**"],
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
    // páginas já visitadas voltam na hora por 30 s (abas, voltar por link); salvar algo
    // (revalidatePath) limpa esse cache, então quem edita vê o dado novo
    staleTimes: { dynamic: 30 },
  },
  async rewrites() {
    // verificação do app nas lojas (Android TWA / iPhone): pastas com ponto não viram rota
    return [
      { source: "/.well-known/assetlinks.json", destination: "/api/well-known/assetlinks" },
      { source: "/.well-known/apple-app-site-association", destination: "/api/well-known/apple-app-site-association" },
    ];
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/api/:path*", headers: [{ key: "Content-Security-Policy", value: API_CSP }] },
      {
        // instalador do Windows: sempre baixa, nunca abre na página
        source: "/programas/:path*",
        headers: [
          { key: "Content-Type", value: "application/octet-stream" },
          { key: "Content-Disposition", value: "attachment" },
          { key: "Cache-Control", value: "no-cache" },
        ],
      },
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
