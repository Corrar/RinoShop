import { beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { contrastRatio, resolveLook, walletLook } from "@/lib/loyalty-look";
import { readStampsToken, stampsToken, stampsUrl, stampsVersion } from "@/lib/wallet-stamps";
import { stampsImage, stripBackground } from "@/lib/wallet-stamps-image";

const look = walletLook(resolveLook({
  loyaltyCardStyle: "color",
  loyaltyCardColor: "#1F3A5F",
  loyaltyStampIcon: "star",
  loyaltyCardName: null,
  brandColor: "#EE5641",
  coverUrl: null,
  logoUrl: null,
}));
const base = { stamps: 3, rewards: 0, goal: 8, look, logoUrl: null as string | null, coverUrl: null as string | null };

beforeEach(() => {
  vi.stubEnv("AUTH_SECRET", "segredo-de-teste-1234567890");
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://vitraa.com.br");
});

describe("token da faixa de selos", () => {
  it("ida e volta: o token devolve o cartão e a versão", () => {
    const v = stampsVersion(base);
    expect(v).toMatch(/^[0-9a-f]{12}$/);
    const token = stampsToken("cmcard123", v);
    expect(readStampsToken(token)).toEqual({ cardId: "cmcard123", version: v });
    // o .png no fim do link também é aceito
    expect(readStampsToken(`${token}.png`)).toEqual({ cardId: "cmcard123", version: v });
    expect(stampsUrl("cmcard123", v)).toBe(`https://vitraa.com.br/api/wallet/stamps/${token}.png`);
  });

  it("trocar 1 caractere da assinatura → inválido", () => {
    const token = stampsToken("cmcard123", stampsVersion(base));
    const last = token.at(-1)!;
    const bad = token.slice(0, -1) + (last === "A" ? "B" : "A");
    expect(readStampsToken(bad)).toBeNull();
    expect(readStampsToken("cmoutro." + token.split(".").slice(1).join("."))).toBeNull();
    expect(readStampsToken("lixo")).toBeNull();
    expect(readStampsToken("")).toBeNull();
  });

  it("token feito com outro segredo → inválido", () => {
    const token = stampsToken("cmcard123", stampsVersion(base));
    vi.stubEnv("AUTH_SECRET", "outro-segredo-totalmente-diferente");
    expect(readStampsToken(token)).toBeNull();
  });

  it("a versão muda quando muda selo, prêmio, meta, cor, ícone ou logo", () => {
    const v = stampsVersion(base);
    const other = (o: Partial<typeof base>) => stampsVersion({ ...base, ...o });
    expect(other({})).toBe(v);
    expect(other({ stamps: 4 })).not.toBe(v);
    expect(other({ rewards: 1 })).not.toBe(v);
    expect(other({ goal: 10 })).not.toBe(v);
    expect(other({ look: { ...look, color: "#000000", background: "#000000" } })).not.toBe(v);
    expect(other({ look: { ...look, icon: "heart" } })).not.toBe(v);
    expect(other({ logoUrl: "https://exemplo.test/logo.png" })).not.toBe(v);
    // a capa só entra no desenho do visual "foto"
    expect(other({ coverUrl: "https://exemplo.test/capa.png" })).toBe(v);
    const photo = { ...look, style: "photo" as const };
    expect(other({ look: photo, coverUrl: "https://exemplo.test/capa.png" })).not.toBe(other({ look: photo }));
  });
});

describe("imagem da faixa", () => {
  it("sai em PNG com 1032 de largura, com cache longo", async () => {
    const res = await stampsImage({ look, goal: 8, stamps: 3, rewardReady: false, logoUrl: null, coverUrl: null });
    const buf = Buffer.from(await res.arrayBuffer());
    expect(res.headers.get("Content-Type")).toBe("image/png");
    expect(res.headers.get("Cache-Control")).toContain("immutable");
    const meta = await sharp(buf).metadata();
    expect(meta.width).toBe(1032);
    // duas linhas de selos grandes
    expect(meta.height).toBeGreaterThan(450);
  }, 30_000);

  it("prêmio liberado e 30 selos também desenham", async () => {
    for (const goal of [3, 12, 30]) {
      const res = await stampsImage({ look, goal, stamps: goal, rewardReady: true, logoUrl: null, coverUrl: null });
      const meta = await sharp(Buffer.from(await res.arrayBuffer())).metadata();
      expect(meta.width).toBe(1032);
      expect(meta.height).toBeLessThanOrEqual(812);
    }
  }, 30_000);

  it("visual foto sem conseguir baixar a capa ainda desenha os selos", async () => {
    const res = await stampsImage({ look: { ...look, style: "photo" }, goal: 10, stamps: 2, rewardReady: false, logoUrl: null, coverUrl: "lixo" });
    const meta = await sharp(Buffer.from(await res.arrayBuffer())).metadata();
    // sem buraco no lugar da foto, e sem guardar esta versão para sempre
    expect([meta.width, meta.height]).toEqual([1032, 480]);
    expect(res.headers.get("Cache-Control")).not.toContain("immutable");
  }, 30_000);
});

describe("fundo da faixa", () => {
  it("selos continuam visíveis em todos os visuais e cores (inclusive Claro com cor clara)", () => {
    for (const style of ["color", "dark", "light"])
      for (const color of ["#FFFFFF", "#F6E05E", "#1F3A5F", "#EE5641", "#2F855A", "#000000"]) {
        const l = walletLook(resolveLook({ loyaltyCardStyle: style, loyaltyCardColor: color, loyaltyStampIcon: null, loyaltyCardName: null, brandColor: "#EE5641", coverUrl: null, logoUrl: null }));
        const bg = stripBackground(l);
        expect(contrastRatio(l.stampFill, bg), `${style} ${color} selo cheio`).toBeGreaterThanOrEqual(2);
        expect(contrastRatio(l.stampEmpty, bg), `${style} ${color} selo vazio`).toBeGreaterThanOrEqual(2.5);
      }
  });
});
