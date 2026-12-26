import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  INSTAGRAM_POSTS_MAX,
  instagramEmbedUrl,
  instagramPostUrl,
  linkSavedMessage,
  parseInstagramPost,
} from "@/lib/instagram/links";

describe("parseInstagramPost", () => {
  it("aceita o link de post copiado do app, com ?igsh= e sem https", () => {
    expect(parseInstagramPost("https://www.instagram.com/p/C9xYz_12-Ab/?igsh=MTc4bWx2")).toEqual({ ok: true, kind: "p", shortcode: "C9xYz_12-Ab" });
    expect(parseInstagramPost("instagram.com/p/C9xYz_12-Ab")).toEqual({ ok: true, kind: "p", shortcode: "C9xYz_12-Ab" });
  });

  it("aceita reel, reels, tv e o link com o @ da conta na frente", () => {
    expect(parseInstagramPost("https://www.instagram.com/reel/DAbc123xyz/")).toEqual({ ok: true, kind: "reel", shortcode: "DAbc123xyz" });
    expect(parseInstagramPost("https://instagram.com/reels/DAbc123xyz/")).toEqual({ ok: true, kind: "reel", shortcode: "DAbc123xyz" });
    expect(parseInstagramPost("https://www.instagram.com/tv/CTv0001abc/")).toEqual({ ok: true, kind: "p", shortcode: "CTv0001abc" });
    expect(parseInstagramPost("https://www.instagram.com/padaria.do.ze/p/C9xYz_12-Ab/")).toEqual({ ok: true, kind: "p", shortcode: "C9xYz_12-Ab" });
    expect(parseInstagramPost("https://instagr.am/p/C9xYz_12-Ab/")).toEqual({ ok: true, kind: "p", shortcode: "C9xYz_12-Ab" });
  });

  it("explica quando o link é do perfil, de um story ou de outro site", () => {
    const perfil = parseInstagramPost("https://www.instagram.com/padaria.do.ze/");
    expect(perfil.ok).toBe(false);
    if (!perfil.ok) expect(perfil.message).toMatch(/perfil/);
    const story = parseInstagramPost("https://www.instagram.com/stories/padaria.do.ze/3412345678901234567/");
    expect(story.ok).toBe(false);
    if (!story.ok) expect(story.message).toMatch(/[Ss]tor/);
    const outro = parseInstagramPost("https://www.facebook.com/p/C9xYz_12-Ab/");
    expect(outro.ok).toBe(false);
    expect(parseInstagramPost("").ok).toBe(false);
  });

  it("link curto de compartilhar (/share/…) não traz o código do post: explica como pegar o certo", () => {
    for (const path of ["share/p/BAxYz12345", "share/reel/BAxYz12345", "share/BAxYz12345", "Share/P/BAxYz12345/?igsh=1"]) {
      const r = parseInstagramPost(`https://www.instagram.com/${path}`);
      expect(r, path).toEqual({
        ok: false,
        message: "Esse é um link curto de compartilhamento. Abra ele no navegador, espere o post carregar e copie o endereço que aparece.",
      });
    }
    // com o nome da conta na frente continua valendo
    expect(parseInstagramPost("https://www.instagram.com/conta/p/C9xYz_12-Ab/")).toEqual({ ok: true, kind: "p", shortcode: "C9xYz_12-Ab" });
  });

  it("recusa código com caracteres estranhos (nada vai parar no endereço do quadro)", () => {
    expect(parseInstagramPost("https://www.instagram.com/p/abc%22onload/").ok).toBe(false);
    expect(parseInstagramPost("https://www.instagram.com/p/ab/").ok).toBe(false);
    expect(parseInstagramPost(`https://www.instagram.com/p/${"a".repeat(300)}/`).ok).toBe(false);
  });
});

describe("endereços do post", () => {
  it("monta o link público e o do quadro oficial", () => {
    expect(instagramPostUrl("p", "C9xYz_12-Ab")).toBe("https://www.instagram.com/p/C9xYz_12-Ab/");
    expect(instagramEmbedUrl("reel", "DAbc123xyz")).toBe("https://www.instagram.com/reel/DAbc123xyz/embed/");
  });

  it("limite de posts por loja", () => {
    expect(INSTAGRAM_POSTS_MAX).toBe(6);
  });
});

describe("recado depois de guardar o link", () => {
  it("só diz que já aparece quando o post está mesmo na página", () => {
    expect(linkSavedMessage({ live: true, fromAccount: false })).toBe("Post adicionado. Já aparece na sua página.");
    expect(linkSavedMessage({ live: false, fromAccount: false })).toBe("Post adicionado. Aparece quando sua loja entrar no ar.");
  });

  it("com a conta conectada, a página mostra os posts da conta e o link fica guardado", () => {
    const text = "Post guardado. Ele aparece se você desconectar a conta do Instagram.";
    expect(linkSavedMessage({ live: true, fromAccount: true })).toBe(text);
    // entrar no ar não basta: com a conta conectada o link segue de fora
    expect(linkSavedMessage({ live: false, fromAccount: true })).toBe(text);
  });
});

describe("campo do link", () => {
  it("o navegador não barra o link sem https, que o app aceita", () => {
    expect(readFileSync("src/components/painel/instagram-link-form.tsx", "utf8")).not.toContain('type="url"');
  });
});
