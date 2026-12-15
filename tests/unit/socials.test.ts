import { describe, expect, it } from "vitest";
import { parseSocial, socialLabel, socialUrl, storeSocialLinks } from "@/lib/socials";

const value = (key: Parameters<typeof parseSocial>[0], raw: string) => {
  const p = parseSocial(key, raw);
  return p.ok ? p.value : `ERRO: ${p.message}`;
};

describe("parseSocial", () => {
  it("vazio vira null", () => {
    expect(value("instagram", "")).toBeNull();
    expect(value("facebook", "   ")).toBeNull();
  });

  it("Instagram: @, link e nome", () => {
    expect(value("instagram", "@padaria.joao")).toBe("padaria.joao");
    expect(value("instagram", "https://www.instagram.com/padaria_joao/?hl=pt")).toBe("padaria_joao");
    expect(value("instagram", "instagram.com/padaria")).toBe("padaria");
    expect(value("instagram", "padaria do joão")).toMatch(/^ERRO/);
  });

  it("Facebook: página, link do celular e perfil por id", () => {
    expect(value("facebook", "https://m.facebook.com/padariadojoao/")).toBe("padariadojoao");
    expect(value("facebook", "fb.com/padaria.joao")).toBe("padaria.joao");
    expect(value("facebook", "https://www.facebook.com/profile.php?id=100012345678&ref=x")).toBe("profile.php?id=100012345678");
    expect(value("facebook", "padaria")).toBe("padaria");
    expect(value("facebook", "ab")).toMatch(/^ERRO/);
  });

  it("TikTok: @ e link", () => {
    expect(value("tiktok", "@padaria.joao")).toBe("padaria.joao");
    expect(value("tiktok", "https://www.tiktok.com/@padaria_joao?lang=pt-BR")).toBe("padaria_joao");
    expect(value("tiktok", "tem espaço")).toMatch(/^ERRO/);
  });

  it("YouTube: @, canal por id e link /c/", () => {
    expect(value("youtube", "padariajoao")).toBe("@padariajoao");
    expect(value("youtube", "https://www.youtube.com/@padariajoao/videos")).toBe("@padariajoao");
    expect(value("youtube", "youtube.com/channel/UC1234567890abcdefghijkl")).toBe("channel/UC1234567890abcdefghijkl");
    expect(value("youtube", "https://youtube.com/c/PadariaJoao")).toBe("c/PadariaJoao");
    expect(value("youtube", "@a")).toMatch(/^ERRO/);
  });

  it("recusa texto enorme", () => {
    expect(value("instagram", "a".repeat(201))).toMatch(/^ERRO/);
  });
});

describe("links e rótulos", () => {
  it("monta o link público de cada rede", () => {
    expect(socialUrl("instagram", "padaria")).toBe("https://instagram.com/padaria");
    expect(socialUrl("facebook", "profile.php?id=100012345678")).toBe("https://facebook.com/profile.php?id=100012345678");
    expect(socialUrl("tiktok", "padaria")).toBe("https://www.tiktok.com/@padaria");
    expect(socialUrl("youtube", "@padaria")).toBe("https://www.youtube.com/@padaria");
  });

  it("valor antigo salvo como link ainda funciona", () => {
    expect(socialUrl("instagram", "https://instagram.com/antiga/")).toBe("https://instagram.com/antiga");
    expect(socialLabel("instagram", "https://instagram.com/antiga/")).toBe("@antiga");
  });

  it("rótulos legíveis", () => {
    expect(socialLabel("tiktok", "padaria")).toBe("@padaria");
    expect(socialLabel("facebook", "profile.php?id=100012345678")).toBe("Página no Facebook");
    expect(socialLabel("youtube", "channel/UC1234567890abcdefghijkl")).toBe("Canal no YouTube");
  });

  it("lista só as redes preenchidas, na ordem fixa", () => {
    const links = storeSocialLinks({ youtube: "@padaria", instagram: "padaria", facebook: null, tiktok: "" });
    expect(links.map((l) => l.key)).toEqual(["instagram", "youtube"]);
    expect(links[0]).toMatchObject({ name: "Instagram", label: "@padaria", href: "https://instagram.com/padaria" });
  });
});
