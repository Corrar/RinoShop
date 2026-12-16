import type { MetadataRoute } from "next";

/** Manifesto do app instalável (PWA): ícone na tela inicial, abre sem barra do navegador */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Vitraa — comércio da Região",
    short_name: "Vitraa",
    description: "Lojas, restaurantes, serviços e cupons do comércio da Região num só app. Peça pelo WhatsApp.",
    lang: "pt-BR",
    dir: "ltr",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    // tela de abertura do Android (antes do site carregar): vermelha, como a abertura do app
    background_color: "#EB3B25",
    theme_color: "#F4F4F2",
    categories: ["food", "shopping", "lifestyle"],
    icons: [
      { src: "/icons/icon-192.png?v=2", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png?v=2", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png?v=2", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // capturas para o diálogo de instalação "rico" do Chrome/Android
    screenshots: [
      { src: "/screenshots/app-narrow.jpg", sizes: "585x1266", type: "image/jpeg", form_factor: "narrow", label: "Início: categorias, cupons e lojas" },
      { src: "/screenshots/app-narrow-cupons.jpg", sizes: "585x1266", type: "image/jpeg", form_factor: "narrow", label: "Cupons das lojas da Região" },
      { src: "/screenshots/app-wide.jpg", sizes: "1280x800", type: "image/jpeg", form_factor: "wide", label: "Vitraa no computador" },
    ],
    shortcuts: [
      { name: "Buscar", url: "/buscar", icons: [{ src: "/icons/icon-192.png?v=2", sizes: "192x192" }] },
      { name: "Cupons", url: "/cupons", icons: [{ src: "/icons/icon-192.png?v=2", sizes: "192x192" }] },
      { name: "Meus pedidos", url: "/pedidos", icons: [{ src: "/icons/icon-192.png?v=2", sizes: "192x192" }] },
    ],
  };
}
