import type { MetadataRoute } from "next";

/** Manifesto do app instalável (PWA): ícone na tela inicial, abre sem barra do navegador */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "RinoShop — tudo de Rinópolis",
    short_name: "RinoShop",
    description: "Lojas, restaurantes, serviços e cupons de Rinópolis num só app. Peça pelo WhatsApp.",
    lang: "pt-BR",
    dir: "ltr",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#FFFFFF",
    theme_color: "#FFFFFF",
    categories: ["food", "shopping", "lifestyle"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Buscar", url: "/buscar", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Cupons", url: "/cupons", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Meus pedidos", url: "/pedidos", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
