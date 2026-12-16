/**
 * Dados estruturados do próprio Vitraa (schema.org), na página inicial:
 * - Organization: nome, logo e os perfis oficiais (sameAs). Com o perfil do Google
 *   Meu Negócio em GOOGLE_BUSINESS_URL, o Google liga o site ao perfil.
 * - WebSite + SearchAction: a busca do Vitraa pode aparecer direto no resultado do Google.
 */
const httpsOnly = (v: string | undefined) => {
  const t = v?.trim();
  return t && /^https:\/\/[^\s"<>]+$/.test(t) ? t : null;
};

export function siteJsonLd(base: string) {
  const sameAs = [process.env.GOOGLE_BUSINESS_URL, process.env.VITRAA_INSTAGRAM_URL].map(httpsOnly).filter((v): v is string => Boolean(v));
  return [
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: "Vitraa",
      url: base,
      logo: `${base}/icons/icon-512.png`,
      description: "O comércio da Região num só app: lojas, restaurantes, farmácias, serviços e cupons de Rinópolis e Piacatu.",
      areaServed: [
        { "@type": "City", name: "Rinópolis", containedInPlace: { "@type": "State", name: "São Paulo" } },
        { "@type": "City", name: "Piacatu", containedInPlace: { "@type": "State", name: "São Paulo" } },
      ],
      ...(sameAs.length ? { sameAs } : {}),
    },
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: "Vitraa",
      url: base,
      inLanguage: "pt-BR",
      potentialAction: {
        "@type": "SearchAction",
        target: { "@type": "EntryPoint", urlTemplate: `${base}/buscar?q={search_term_string}` },
        "query-input": "required name=search_term_string",
      },
    },
  ];
}
