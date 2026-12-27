import type { MetadataRoute } from "next";
import { RIDER_APP } from "@/components/motoboy-app/shell/app";

// a convenção app/manifest.ts só vale na raiz: o manifesto deste app é uma rota comum, ligada pelo layout
export const dynamic = "force-static";

const icon = { src: RIDER_APP.icon, sizes: "192x192", type: "image/png" };
const manifest: MetadataRoute.Manifest = {
  id: RIDER_APP.id,
  name: RIDER_APP.name,
  short_name: RIDER_APP.shortName,
  description: "Entregas, ganhos, trabalhos e perfil de quem entrega para as lojas do Vitraa.",
  lang: "pt-BR",
  dir: "ltr",
  start_url: RIDER_APP.start,
  scope: RIDER_APP.scope,
  display: "standalone",
  orientation: "portrait",
  // abertura escura, a cor do ícone; a do app do cliente é vermelha
  background_color: "#1C1B19",
  theme_color: "#F4F4F2",
  categories: ["business", "productivity"],
  icons: [
    { ...icon, purpose: "any" },
    { src: "/icons/motoboy/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    { src: "/icons/motoboy/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ],
  shortcuts: [
    { name: "Entregas", url: RIDER_APP.start, icons: [icon] },
    { name: "Ganhos", url: RIDER_APP.earnings, icons: [icon] },
  ],
};

export const GET = () => new Response(JSON.stringify(manifest), { headers: { "content-type": "application/manifest+json; charset=utf-8" } });
