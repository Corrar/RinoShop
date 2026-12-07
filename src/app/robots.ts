import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  const base = siteUrl();
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/painel", "/admin", "/api/", "/entrar", "/cadastro", "/perfil", "/favoritos", "/pedidos"],
    },
    sitemap: `${base}/sitemap.xml`,
  };
}
