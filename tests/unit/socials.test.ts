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

  it("Facebook: link de compartilhar, de pessoa, de página e de outro idioma levam ao lugar certo", () => {
    expect(value("facebook", "https://www.facebook.com/share/1AbCdEfGhi/?mibextid=wwXIfr")).toBe("share/1AbCdEfGhi");
    expect(value("facebook", "https://www.facebook.com/people/Padaria-do-Jo%C3%A3o/61550001112223/")).toBe("profile.php?id=61550001112223");
    expect(value("facebook", "facebook.com/pages/Padaria/123456789012")).toBe("profile.php?id=123456789012");
    expect(value("facebook", "https://www.facebook.com/p/Padaria-do-Joao-61550001112223/")).toBe("profile.php?id=61550001112223");
    expect(value("facebook", "https://pt-br.facebook.com/padariadojoao")).toBe("padariadojoao");
    expect(value("facebook", "https://web.facebook.com/padariadojoao?_rdc=1")).toBe("padariadojoao");
    // gravado de novo, continua igual
    expect(value("facebook", "share/1AbCdEfGhi")).toBe("share/1AbCdEfGhi");
    expect(socialUrl("facebook", "share/1AbCdEfGhi")).toBe("https://facebook.com/share/1AbCdEfGhi");
    expect(socialLabel("facebook", "share/1AbCdEfGhi")).toBe("Página no Facebook");
  });

  it("Facebook: pedaço de link que não é página não passa", () => {
    for (const raw of [
      "share",
      "people",
      "https://www.facebook.com/share/",
      "https://www.facebook.com/share/p/1AbCdEfGhi/",
      "https://www.facebook.com/share/v/1AbCdEfGhi/",
      "https://www.facebook.com/groups/123456",
      "https://www.facebook.com/watch/?v=123456",
      "https://www.facebook.com/reel/123456",
      "https://www.facebook.com/photo.php?fbid=1",
      "https://www.facebook.com/story.php?story_fbid=1&id=2",
      "https://www.facebook.com",
      "https://www.instagram.com/padaria",
    ])
      expect(value("facebook", raw), raw).toMatch(/^ERRO/);
  });

  it("TikTok: link curto do botão Compartilhar não vira um @ inventado", () => {
    for (const raw of ["https://vm.tiktok.com/ZMabc123/", "vt.tiktok.com/ZSabc123", "https://www.tiktok.com/t/ZTabc123/", "https://www.tiktok.com"])
      expect(value("tiktok", raw), raw).toMatch(/^ERRO/);
  });

  it("Instagram: link de publicação é recusado; o de stories e o do aplicativo dão o @", () => {
    for (const raw of ["https://www.instagram.com/p/CxYz123/", "instagram.com/reel/CxYz123", "https://www.instagram.com/reels/CxYz/", "https://www.instagram.com/tv/Cx/", "https://www.instagram.com/explore/", "https://www.instagram.com/share/abc", "https://www.instagram.com"])
      expect(value("instagram", raw), raw).toMatch(/^ERRO/);
    expect(value("instagram", "https://www.instagram.com/stories/padaria/3123/")).toBe("padaria");
    expect(value("instagram", "https://instagram.com/_u/padaria")).toBe("padaria");
  });

  it("YouTube: link de vídeo não é canal", () => {
    for (const raw of ["https://youtu.be/dQw4w9WgXcQ", "https://www.youtube.com/watch?v=dQw4w9WgXcQ", "youtube.com/shorts/dQw4w9WgXcQ", "https://www.youtube.com/live/abc", "https://www.youtube.com/playlist?list=PL1", "https://www.youtube.com"])
      expect(value("youtube", raw), raw).toMatch(/^ERRO/);
  });

  it("link de outro site não vira usuário da rede", () => {
    for (const key of ["instagram", "facebook", "tiktok", "youtube"] as const)
      for (const raw of [
        "https://linktr.ee/saborpraca",
        "linktr.ee/saborpraca",
        "https://www.kwai.com/@saborpraca",
        "http://evil.com/x",
        "HTTPS://evil.com",
        "https://evil.com?x=1",
        "www.saborpraca.com.br",
        "https://instagram.com.br/saborpraca",
        "https://meuinstagram.com/saborpraca",
        "https://youtube.com.br/saborpraca",
        "https://m.kwai.com/saborpraca",
      ])
        expect(value(key, raw), `${key} ${raw}`).toMatch(/^ERRO/);
    // rede trocada de campo
    expect(value("tiktok", "https://www.instagram.com/padaria")).toMatch(/^ERRO/);
    expect(value("youtube", "facebook.com/padaria")).toMatch(/^ERRO/);
  });

  it("nome com ponto continua valendo, mesmo parecendo um site", () => {
    for (const name of ["loja.com", "padaria.joao", "m.padaria", "mobile.shop"]) {
      for (const key of ["instagram", "facebook", "tiktok"] as const) {
        expect(value(key, name), `${key} ${name}`).toBe(name);
        expect(value(key, `@${name}`), `${key} @${name}`).toBe(name);
      }
      expect(value("youtube", name)).toBe(`@${name}`);
    }
    expect(socialUrl("instagram", "loja.com")).toBe("https://instagram.com/loja.com");
    // o "m." faz parte do nome gravado: sem ele o link abriria o perfil de outra pessoa
    expect(socialUrl("instagram", "m.padaria")).toBe("https://instagram.com/m.padaria");
  });

  it("nome com ponto dentro do link da própria rede", () => {
    expect(value("instagram", "https://www.instagram.com/loja.com/reels/?igsh=abc")).toBe("loja.com");
    expect(value("instagram", "m.instagram.com/loja.com")).toBe("loja.com");
    expect(value("instagram", "www.instagram.com/stories/loja.com/123/")).toBe("loja.com");
    expect(value("facebook", "http://www.fb.com/loja.com/photos")).toBe("loja.com");
    expect(value("facebook", "mobile.facebook.com/loja.com?ref=x")).toBe("loja.com");
    expect(value("tiktok", "m.tiktok.com/@loja.com/video/1")).toBe("loja.com");
    expect(value("youtube", "m.youtube.com/@loja.com/videos")).toBe("@loja.com");
    // resto de link sem site nenhum
    expect(value("instagram", "padaria/")).toBe("padaria");
    expect(value("instagram", "https://padaria")).toBe("padaria");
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
