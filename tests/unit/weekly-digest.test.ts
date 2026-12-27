import { describe, expect, it } from "vitest";
import { digestNumbers, digestWeek, nextStep, weeklyDigestEmail, weeklyDigestPush } from "@/lib/weekly-digest";
import { checklistItems, type ChecklistItem } from "@/lib/store-readiness";

const item = (key: string, label: string, done: boolean, href = `/painel/${key}`): ChecklistItem => ({
  key,
  label,
  hint: "",
  short: key,
  done,
  href,
});
const complete = [item("logo", "Envie o logo", true), item("cupom", "Crie um cupom", true)];

describe("números da semana", () => {
  it("plural e singular", () => {
    expect(digestNumbers({ views: 48, contacts: 6, orders: 3 })).toBe("48 visitas, 6 contatos e 3 pedidos.");
    expect(digestNumbers({ views: 1, contacts: 1, orders: 1 })).toBe("1 visita, 1 contato e 1 pedido.");
    expect(digestNumbers({ views: 12, contacts: 0, orders: 0 })).toBe("12 visitas, 0 contatos e 0 pedidos.");
  });
  it("semana vazia", () => {
    expect(digestNumbers({ views: 0, contacts: 0, orders: 0 })).toBe("Nenhuma visita na semana passada.");
  });
  it("milhar no formato brasileiro", () => {
    expect(digestNumbers({ views: 1234, contacts: 0, orders: 0 })).toBe("1.234 visitas, 0 contatos e 0 pedidos.");
  });
});

describe("próximo passo", () => {
  it("primeiro item que falta no checklist, com o link dele", () => {
    const items = [item("logo", "Envie o logo", true), item("fotos", "Coloque foto em 5 produtos", false, "/painel/produtos"), item("cupom", "Crie um cupom", false)];
    expect(nextStep(items, { views: 10, contacts: 0, orders: 0 }, false)).toEqual({
      text: "coloque foto em 5 produtos",
      href: "/painel/produtos",
    });
  });
  it("loja sem nenhum produto: o lembrete e o e-mail pedem os produtos antes do logo", () => {
    const { items } = checklistItems(
      { logoUrl: null, coverUrl: null, description: "", openingHours: "{}", catalogOnRequest: false },
      { products: 0, withPhoto: 0, coupons: 0, shared: false },
    );
    const stats = { views: 10, contacts: 0, orders: 0 };
    expect(nextStep(items, stats, false)).toEqual({ text: "cadastre 5 produtos ou serviços", href: "/painel/produtos" });
    const { content } = weeklyDigestEmail({ storeName: "Loja X", stats, items, loyaltyEnabled: false, base: "https://vitraa.com.br", stopUrl: "https://vitraa.com.br/x" });
    expect(content.list?.items.map((i) => i.text)).toEqual(["Cadastre 5 produtos ou serviços", "Envie o logo", "Coloque uma foto de capa"]);
    expect(content).toMatchObject({ button: "Cadastre 5 produtos ou serviços", url: "https://vitraa.com.br/painel/produtos" });
  });
  it("checklist completo, com visitas e sem pedido: divulgar o cupom", () => {
    expect(nextStep(complete, { views: 10, contacts: 2, orders: 0 }, false)).toEqual({
      text: "divulgue seu cupom no status do WhatsApp",
      href: "/painel/divulgar",
    });
  });
  it("checklist completo, sem visitas: divulgar o link", () => {
    expect(nextStep(complete, { views: 0, contacts: 0, orders: 0 }, false)).toEqual({
      text: "poste o link da loja no status do WhatsApp",
      href: "/painel/divulgar",
    });
  });
  it("teve pedido e o cartão fidelidade está desligado: ativar", () => {
    expect(nextStep(complete, { views: 30, contacts: 3, orders: 2 }, false)).toEqual({
      text: "ative o cartão fidelidade para o cliente voltar",
      href: "/painel/fidelidade",
    });
  });
  it("teve pedido e já tem fidelidade: ver as avaliações", () => {
    expect(nextStep(complete, { views: 30, contacts: 3, orders: 2 }, true)).toEqual({
      text: "veja o que os clientes acharam",
      href: "/painel/avaliacoes",
    });
  });
});

describe("aviso", () => {
  it("título, texto, link e tag por loja", () => {
    const p = weeklyDigestPush({
      storeId: "s1",
      storeName: "Açaí Tropical",
      stats: { views: 48, contacts: 6, orders: 3 },
      items: [item("fotos", "Coloque foto em 5 produtos", false, "/painel/produtos")],
      loyaltyEnabled: false,
    });
    expect(p).toEqual({
      title: "Sua semana · Açaí Tropical",
      body: "48 visitas, 6 contatos e 3 pedidos. Próximo passo: coloque foto em 5 produtos.",
      url: "/painel/produtos",
      tag: "vitraa-semana-s1",
      quiet: true,
      calm: true,
    });
  });
});

describe("e-mail da semana (dono sem aparelho)", () => {
  const mail = (over: Partial<Parameters<typeof weeklyDigestEmail>[0]> = {}) =>
    weeklyDigestEmail({
      storeName: "Açaí Tropical",
      stats: { views: 48, contacts: 6, orders: 3 },
      items: [
        item("logo", "Envie o logo", false, "/painel/loja?secao=visual"),
        item("horarios", "Informe os horários", true),
        item("fotos", "Coloque foto em 5 produtos", false, "/painel/produtos"),
        item("cupom", "Crie um cupom", false, "/painel/cupons/novo"),
        item("divulgar", "Divulgue sua loja", false, "/painel/divulgar"),
      ],
      loyaltyEnabled: false,
      base: "https://vitraa.com.br",
      stopUrl: "https://vitraa.com.br/email/lembrete-semanal?loja=s1&t=abc",
      ...over,
    });

  it("números, até 3 passos que faltam com link absoluto e o botão no primeiro", () => {
    const m = mail();
    expect(m.subject).toBe("Sua semana · Açaí Tropical");
    expect(m.content.intro).toBe("Na semana passada: 48 visitas, 6 contatos e 3 pedidos.");
    expect(m.content.list?.items).toEqual([
      { text: "Envie o logo", url: "https://vitraa.com.br/painel/loja?secao=visual" },
      { text: "Coloque foto em 5 produtos", url: "https://vitraa.com.br/painel/produtos" },
      { text: "Crie um cupom", url: "https://vitraa.com.br/painel/cupons/novo" },
    ]);
    expect(m.content).toMatchObject({ button: "Envie o logo", url: "https://vitraa.com.br/painel/loja?secao=visual" });
    expect(m.content.footerLink).toEqual({ text: "Não quero mais receber este e-mail", url: "https://vitraa.com.br/email/lembrete-semanal?loja=s1&t=abc" });
  });

  it("loja completa: sem lista, com a dica da semana e o botão para ela", () => {
    const m = mail({ items: complete, stats: { views: 0, contacts: 0, orders: 0 } });
    expect(m.content.list).toBeUndefined();
    expect(m.content.intro).toBe("Nenhuma visita na semana passada. Próximo passo: poste o link da loja no status do WhatsApp.");
    expect(m.content).toMatchObject({ button: "Abrir no painel", url: "https://vitraa.com.br/painel/divulgar" });
  });

  it("garagem não recebe pedido: nada de dica sobre avisos de pedido", () => {
    expect(mail().content.outro).toContain("avisos");
    expect(mail({ garage: true }).content.outro).not.toContain("pedido");
  });
});

describe("semana do lembrete", () => {
  it("7 dias locais completos antes do envio (segunda 9h40 em Brasília)", () => {
    const now = new Date("2026-12-21T12:41:00Z"); // segunda, 09:41 em Brasília
    const w = digestWeek(now);
    expect(w.since.toISOString()).toBe("2026-12-14T03:00:00.000Z"); // segunda anterior, 00:00 local
    expect(w.until.toISOString()).toBe("2026-12-21T03:00:00.000Z"); // hoje, 00:00 local
    const ms = digestWeek(now, "America/Campo_Grande");
    expect(ms.since.toISOString()).toBe("2026-12-14T04:00:00.000Z");
    expect(ms.until.toISOString()).toBe("2026-12-21T04:00:00.000Z");
  });
});
