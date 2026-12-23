import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  const base = siteUrl();
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/painel", "/equipe", "/admin", "/api/", "/entrar", "/cadastro", "/perfil", "/favoritos", "/pedidos", "/offline"],
    },
    sitemap: `${base}/sitemap.xml`,
  };
}
