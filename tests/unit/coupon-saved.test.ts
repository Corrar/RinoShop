import { describe, expect, it } from "vitest";
import { couponStatus, deleteInAdsText, pausedInAdsText, savedKey, savedText } from "@/components/painel/coupon-utils";

/* Depois de salvar, o aviso só diz "já aparece no app" quando o cupom aparece mesmo */

const now = new Date("2026-12-26T15:00:00Z");
const day = (n: number) => new Date(now.getTime() + n * 86_400_000);
const terms = { discountType: "PERCENT", discountValue: 10, minOrder: null, maxUses: null, uses: 0 };
type Case = Partial<Omit<Parameters<typeof savedKey>[0], "status">> & { active?: boolean; startsAt?: Date; endsAt?: Date | null };
const key = ({ active = true, startsAt = day(-1), endsAt = null, ...over }: Case = {}) =>
  savedKey({ existing: false, paused: false, idle: null, adGap: false, noBag: false, storeLive: true, status: couponStatus({ ...terms, active, startsAt, endsAt }, now), ...over });

describe("aviso depois de salvar o cupom", () => {
  it("cupom novo que vale agora: já aparece no app", () => {
    expect(key()).toBe("novo");
    expect(savedText(key())).toMatch(/já aparece/);
  });

  it("começa depois, está desligado ou já acabou: não diz que aparece", () => {
    expect(key({ startsAt: day(3) })).toBe("agendado");
    expect(key({ active: false })).toBe("desligado");
    expect(key({ active: false, startsAt: day(3) })).toBe("desligado");
    expect(key({ startsAt: day(-9), endsAt: day(-2) })).toBe("encerrado");
    for (const k of ["agendado", "desligado", "encerrado"]) expect(savedText(k)).not.toMatch(/já aparece/);
  });

  it("loja fora do ar (em análise, suspensa, de teste): aviso sem prometer nada", () => {
    expect(key({ storeLive: false })).toBe("criado");
    expect(key({ storeLive: false, startsAt: day(3) })).toBe("criado");
    expect(key({ storeLive: false, active: false })).toBe("desligado");
    expect(savedText("criado")).toBe("Cupom criado!");
  });

  it("limite do plano cheio e cupom editado continuam com o aviso de antes", () => {
    expect(key({ paused: true, active: false })).toBe("pausado");
    expect(key({ paused: true, active: false, existing: true })).toBe("pausado");
    expect(key({ existing: true })).toBe("editado");
    expect(key({ existing: true, startsAt: day(3) })).toBe("editado");
  });

  it("entrega grátis que não serve para ninguém: o motivo vem antes de tudo (nem vale pausar outro por ele)", () => {
    expect(key({ idle: "sem-entrega" })).toBe("sem-entrega");
    expect(key({ idle: "gratis", existing: true })).toBe("gratis");
    expect(key({ idle: "a-combinar", paused: true, active: false })).toBe("a-combinar");
    expect(savedText("gratis")).toContain("sua entrega já é grátis");
  });

  it("loja sem produto para pôr na sacola: diz que só aparece quando tiver", () => {
    expect(key({ noBag: true })).toBe("sem-produto");
    expect(key({ noBag: true, startsAt: day(3) })).toBe("sem-produto");
    expect(key({ noBag: true, existing: true })).toBe("sem-produto");
    expect(savedText("sem-produto")).toBe("Cupom salvo. Sua loja ainda não tem produto para o cliente pôr na sacola. O cupom só aparece quando tiver.");
    // desligado ou vencido: esse é o motivo de não aparecer agora
    expect(key({ noBag: true, active: false })).toBe("desligado");
    expect(key({ noBag: true, startsAt: day(-9), endsAt: day(-2) })).toBe("encerrado");
  });

  it("cupom que está num anúncio em dias em que não vale: avisa no lugar de “Cupom atualizado”", () => {
    expect(key({ existing: true, adGap: true })).toBe("anuncio");
    expect(savedText("anuncio")).toMatch(/destaque/);
    // o limite do plano explica melhor o que aconteceu
    expect(key({ existing: true, adGap: true, paused: true, active: false })).toBe("pausado");
  });

  it("chave desconhecida no endereço não mostra nada", () => {
    for (const k of [undefined, "", "xyz", "constructor", "toString", ["novo", "editado"]]) expect(savedText(k)).toBeNull();
    expect(savedText("removido")).toBe("Cupom excluído.");
  });
});

describe("pausar ou excluir um cupom que está num anúncio: o texto diz qual", () => {
  it("um anúncio", () => {
    expect(pausedInAdsText(["10% OFF"])).toMatch(/^Cupom pausado\. Ele está no destaque “10% OFF”/);
    expect(deleteInAdsText(["10% OFF"])).toMatch(/^Este cupom está no destaque “10% OFF”.*Excluir mesmo assim\?/);
  });
  it("mais de um, sem repetir o mesmo nome", () => {
    expect(deleteInAdsText(["10% OFF", "Volte", "10% OFF"])).toContain("nos destaques “10% OFF” e “Volte”.");
  });
});
