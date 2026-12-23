import { afterEach, describe, expect, it } from "vitest";
import { siteJsonLd } from "@/lib/seo-site";

const BASE = "https://vitraa.com.br";

afterEach(() => {
  delete process.env.GOOGLE_BUSINESS_URL;
  delete process.env.VITRAA_INSTAGRAM_URL;
});

describe("dados estruturados do Vitraa (Google)", () => {
  it("Organization com logo e WebSite com a caixa de busca apontando para /buscar", () => {
    const [org, site] = siteJsonLd(BASE) as Record<string, unknown>[];
    expect(org).toMatchObject({ "@type": "Organization", name: "Vitraa", url: BASE, logo: `${BASE}/icons/icon-512.png` });
    expect(org.sameAs).toBeUndefined();
    expect(site).toMatchObject({
      "@type": "WebSite",
      url: BASE,
      potentialAction: { "@type": "SearchAction", target: { urlTemplate: `${BASE}/buscar?q={search_term_string}` }, "query-input": "required name=search_term_string" },
    });
  });

  it("cada cidade no estado dela", () => {
    const [org] = siteJsonLd(BASE) as { areaServed: { name: string; containedInPlace: { name: string } }[] }[];
    const uf = (n: string) => org.areaServed.find((c) => c.name === n)?.containedInPlace.name;
    expect(uf("Rinópolis")).toBe("São Paulo");
    expect(uf("Três Lagoas")).toBe("Mato Grosso do Sul");
  });

  it("liga o perfil do Google Meu Negócio e o Instagram quando configurados (só links https)", () => {
    process.env.GOOGLE_BUSINESS_URL = "https://maps.app.goo.gl/abc123";
    process.env.VITRAA_INSTAGRAM_URL = "javascript:alert(1)";
    const [org] = siteJsonLd(BASE) as Record<string, unknown>[];
    expect(org.sameAs).toEqual(["https://maps.app.goo.gl/abc123"]);
  });
});
