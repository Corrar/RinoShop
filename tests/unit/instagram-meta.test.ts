import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { isInstagramCdn, parseSignedRequest, pickApiMedia, type ApiMedia } from "@/lib/instagram/meta";

const media = (over: Partial<ApiMedia>): ApiMedia => ({
  id: "1789",
  media_type: "IMAGE",
  media_url: "https://scontent.cdninstagram.com/foto.jpg",
  permalink: "https://www.instagram.com/p/C9xYz_12-Ab/",
  caption: "Bolo de pote",
  timestamp: "2026-12-10T15:20:00+0000",
  ...over,
});

describe("pickApiMedia", () => {
  it("usa a foto do post, a capa do vídeo e o tipo pelo link", () => {
    const out = pickApiMedia(
      [
        media({}),
        media({ id: "2", media_type: "VIDEO", media_url: "https://scontent.cdninstagram.com/video.mp4", thumbnail_url: "https://scontent-gru1-1.cdninstagram.com/capa.jpg", permalink: "https://www.instagram.com/reel/DAbc123xyz/" }),
        media({ id: "3", media_type: "CAROUSEL_ALBUM", permalink: "https://www.instagram.com/p/CCarrossel1/" }),
      ],
      6,
    );
    expect(out.map((m) => [m.mediaId, m.kind, m.shortcode, m.imageSource])).toEqual([
      ["1789", "p", "C9xYz_12-Ab", "https://scontent.cdninstagram.com/foto.jpg"],
      ["2", "reel", "DAbc123xyz", "https://scontent-gru1-1.cdninstagram.com/capa.jpg"],
      ["3", "p", "CCarrossel1", "https://scontent.cdninstagram.com/foto.jpg"],
    ]);
    expect(out[0].postedAt?.toISOString()).toBe("2026-12-10T15:20:00.000Z");
  });

  it("pula o que não tem foto, link estranho, foto fora do CDN do Instagram ou sem https, e repetido; respeita o limite", () => {
    const out = pickApiMedia(
      [
        media({ id: "a", media_url: undefined }),
        media({ id: "b", permalink: "https://www.instagram.com/padaria/" }),
        media({ id: "c", media_url: "http://scontent.cdninstagram.com/foto.jpg" }),
        media({ id: "c2", media_url: "https://169.254.169.254/latest/meta-data" }),
        media({ id: "c3", media_url: "https://cdninstagram.com.evil.example/foto.jpg" }),
        media({ id: "d" }),
        media({ id: "e" }), // mesmo post (mesmo link) do anterior
        media({ id: "f", permalink: "https://www.instagram.com/p/COutroPost1/" }),
        media({ id: "g", permalink: "https://www.instagram.com/p/CTerceiro11/" }),
      ],
      2,
    );
    expect(out.map((m) => m.mediaId)).toEqual(["d", "f"]);
  });

  it("legenda curta e data inválida vira vazio", () => {
    const [m] = pickApiMedia([media({ caption: "x".repeat(900), timestamp: "ontem" })], 6);
    expect(m.caption.length).toBeLessThanOrEqual(300);
    expect(m.postedAt).toBeNull();
  });
});

describe("isInstagramCdn", () => {
  it("só os servidores de imagem do Instagram/Meta, em https", () => {
    expect(isInstagramCdn("https://scontent-gru2-1.cdninstagram.com/v/t51/foto.jpg?x=1")).toBe(true);
    expect(isInstagramCdn("https://scontent.xx.fbcdn.net/foto.jpg")).toBe(true);
    expect(isInstagramCdn("http://scontent.cdninstagram.com/foto.jpg")).toBe(false);
    expect(isInstagramCdn("https://localhost/foto.jpg")).toBe(false);
    expect(isInstagramCdn("https://cdninstagram.com.evil.example/foto.jpg")).toBe(false);
    expect(isInstagramCdn("nada")).toBe(false);
  });
});

describe("parseSignedRequest", () => {
  const secret = "segredo-do-app";
  const sign = (payload: object, key = secret) => {
    const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
    const sig = createHmac("sha256", key).update(body).digest("base64url");
    return `${sig}.${body}`;
  };

  it("lê o user_id quando a assinatura confere", () => {
    expect(parseSignedRequest(sign({ algorithm: "HMAC-SHA256", user_id: "17841400000" }), secret)).toEqual({ userId: "17841400000" });
  });

  it("recusa assinatura errada, outro algoritmo, sem segredo e lixo", () => {
    expect(parseSignedRequest(sign({ algorithm: "HMAC-SHA256", user_id: "1" }, "outro"), secret)).toBeNull();
    expect(parseSignedRequest(sign({ algorithm: "none", user_id: "1" }), secret)).toBeNull();
    expect(parseSignedRequest(sign({ algorithm: "HMAC-SHA256", user_id: "1" }), "")).toBeNull();
    expect(parseSignedRequest("abc", secret)).toBeNull();
    expect(parseSignedRequest("", secret)).toBeNull();
  });
});
