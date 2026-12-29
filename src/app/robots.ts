import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  const base = siteUrl();
  return {
    rules: {
      userAgent: "*",
      // vale a regra mais longa: "Cadastre sua empresa" é pública, o resto de /cadastro não
      allow: ["/", "/cadastro/empresa"],
      // a vaga (/m/...) fica de fora desta lista: bloqueada, o buscador nunca leria o noindex dela
      disallow: [
        "/painel", "/equipe", "/admin", "/api/", "/entrar", "/cadastro", "/perfil", "/favoritos", "/pedidos", "/agenda", "/offline",
        // com a barra: sem ela, levaria junto o cadastro público (/motoboys)
        "/motoboy/", "/motoboys/meu", "/motoboys/cadastro", "/motoboys/combinado",
      ],
    },
    sitemap: `${base}/sitemap.xml`,
  };
}
