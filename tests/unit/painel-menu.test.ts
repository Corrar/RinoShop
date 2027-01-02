/** Menu do painel por profissão: o que fica na frente, o que vai para "Ver tudo" e o que o botão Criar oferece. */
import { describe, expect, it } from "vitest";
import { parseBooking } from "@/lib/booking";
import { barOf } from "@/lib/client-card";
import { panelKit, type PanelStore } from "@/lib/painel-kit";
import { createActions, menuOf, type MenuUse } from "@/lib/painel-menu";
import { PACKS, packOf } from "@/lib/trade-packs";

type Opt = { use?: MenuUse; inApp?: boolean; couriers?: boolean; whatsapp?: boolean };
const store = (slug: string, over: Partial<PanelStore> = {}): PanelStore => ({ category: { slug }, booking: {}, name: "Loja Exemplo", ...over });
const TIME = { booking: { mode: "TIME" } };
function see(s: PanelStore, { use = {}, inApp = false, couriers = true, whatsapp = false }: Opt = {}) {
  const kit = panelKit(s, true);
  const bar = barOf(s, kit);
  const about = { store: s, kit, bar, use, inApp, couriers, whatsapp };
  const m = menuOf(about);
  const front = m.front.map((i) => i.label);
  const groups = m.groups.flatMap((g) => g.items);
  return { ...m, bar, front, rows: groups.map((i) => i.label), rest: m.rest.map((i) => i.label), all: [...m.front, ...groups, ...m.rest], groups: m.groups, create: createActions(about) };
}
const SHOPS: Record<string, PanelStore> = {
  barbeiro: store("beleza", { trade: "barbeiro" }),
  barbeiroHora: store("beleza", { trade: "barbeiro", ...TIME }),
  manicure: store("beleza", { trade: "unhas", ...TIME }),
  psicologa: store("saude", { trade: "psico", ...TIME }),
  nutri: store("saude", { trade: "nutri", ...TIME }),
  eletricista: store("servicos", { trade: "eletricista", offersServices: true }),
  fotografo: store("servicos", { trade: "fotografo", offersServices: true, ...TIME }),
  advogado: store("servicos", { trade: "advogado", offersServices: true }),
  mecanico: store("automotivo", { trade: "mecanico", offersServices: true }),
  petshop: store("pet", { trade: "banho-tosa", offersServices: true, ...TIME }),
  personal: store("servicos", { trade: "personal", offersServices: true, ...TIME }),
  pastelaria: store("lanches"),
  acai: store("acai-e-doces"),
  confeitaria: store("acai-e-doces", { name: "Doces da Lia Confeitaria" }),
  moda: store("moda"),
  mercado: store("mercados"),
  garagem: store("automotivo", { sellsVehicles: true }),
  clinica: store("saude", { name: "Clínica Vida" }),
};
const PROMO = ["Cupons", "Promoção", "Fidelidade", "Destaques"];

describe("menu de cada profissão", () => {
  it("nada se repete, a grade tem seis e o que está na barra não volta", () => {
    for (const [k, s] of Object.entries(SHOPS)) {
      const m = see(s);
      const hrefs = m.all.map((i) => i.href);
      expect(new Set(hrefs).size, k).toBe(hrefs.length);
      for (const h of ["/painel", ...m.bar]) expect(hrefs, k).not.toContain(h);
      expect(m.front, k).toHaveLength(6);
      // cabe em uma tela e meia: poucas linhas à vista
      expect(m.rows.length, `${k}: ${m.rows}`).toBeLessThanOrEqual(11);
      for (const g of m.groups) expect(g.items.length, k).toBeGreaterThan(0);
    }
  });
  it("toda loja tem Caixa no grupo de acompanhar", () => {
    for (const [k, s] of Object.entries(SHOPS)) expect(see(s).groups.find((g) => g.title === "Acompanhar")?.items[0], k).toMatchObject({ href: "/painel/caixa", label: "Caixa" });
  });
  it("impressora e motoboy só ficam à vista em quem vende e entrega", () => {
    for (const k of ["manicure", "psicologa", "eletricista", "fotografo", "advogado", "petshop", "personal"]) {
      const m = see(SHOPS[k]);
      expect(m.rest, k).toEqual(expect.arrayContaining(["Impressora", "Motoboys"]));
    }
    for (const k of ["pastelaria", "acai", "mercado", "moda", "confeitaria"]) expect(see(SHOPS[k]).rest, k).not.toContain("Motoboys");
    // sem a rede na cidade, ninguém vê
    expect(see(SHOPS.pastelaria, { couriers: false }).all.map((i) => i.label)).not.toContain("Motoboys");
  });
  it("em uso, volta para a frente para poder desligar", () => {
    const m = see(SHOPS.manicure, { use: { couriers: true } });
    expect(m.rest).not.toContain("Motoboys");
    expect(m.rows).toContain("Motoboys");
    const e = see(SHOPS.eletricista, { use: { loyalty: true, deals: 1 } });
    expect(e.rows).toEqual(expect.arrayContaining(["Fidelidade", "Promoção"]));
  });
  it("conselho que proíbe propaganda de preço: nada de cupom, promoção, fidelidade nem destaque", () => {
    for (const pack of Object.values(PACKS).filter((p) => p.careful.noPromo)) {
      const s = store(pack.kind === "health" ? "saude" : "servicos", { trade: pack.id, offersServices: true, ...TIME });
      const m = see(s);
      for (const p of PROMO) expect(m.all.map((i) => i.label), pack.id).not.toContain(p);
      expect(m.create.map((a) => a.href).join(), pack.id).not.toMatch(/cupons|promocoes|destaques/);
    }
    // ligado antes: continua à vista, com o estado
    const on = see(SHOPS.psicologa, { use: { coupons: 2, liveCoupons: 2, loyalty: true } });
    expect(on.groups.flatMap((g) => g.items).filter((i) => PROMO.includes(i.label)).map((i) => [i.label, i.note])).toEqual([["Cupons", "2 ativos"], ["Fidelidade", "Ligada"]]);
  });
  it("saúde sem profissão reconhecida: propaganda só em Ver tudo, e foto de trabalho também", () => {
    expect(see(SHOPS.clinica).rest).toEqual(expect.arrayContaining([...PROMO, "Trabalhos"]));
    expect(see(SHOPS.psicologa).rest).toContain("Trabalhos");
  });
  it("um item só não vira gaveta: fica no grupo dele", () => {
    const lone = Object.values(SHOPS).flatMap((s) => [undefined, { use: { loyalty: true, deals: 1, coupons: 1, works: true, ads: 1 } }].map((o) => see(s, o)));
    for (const m of lone) expect(m.rest).not.toHaveLength(1);
    const m = see(SHOPS.psicologa, { use: { works: true, couriers: true } });
    expect([m.rest, m.rows.includes("Impressora")]).toEqual([[], true]);
  });
  it("o que importa aparece curto à direita", () => {
    const note = (s: PanelStore, label: string, o?: Opt) => see(s, o).all.find((i) => i.label === label)?.note;
    expect(note(SHOPS.mercado, "Cupons", { use: { coupons: 3, liveCoupons: 1 } })).toBe("1 ativo");
    expect(note(SHOPS.mercado, "Cupons", { use: { coupons: 1, liveCoupons: 0 } })).toBeUndefined();
    expect(note(SHOPS.mercado, "Promoção", { use: { deals: 2 } })).toBe("2 ativas");
    expect(note(SHOPS.mercado, "Fidelidade")).toBe("Desligada");
    expect(note(SHOPS.eletricista, "Agenda")).toBeUndefined();
    expect(note(SHOPS.fotografo, "Agenda")).toBeUndefined();
  });
  it("ficha curta guardada continua à mão em quem mudou de profissão ou de ramo", () => {
    const labels = (s: PanelStore, use: MenuUse) => see(s, { use }).all.filter((i) => i.href === "/painel/clientes").map((i) => i.label);
    expect(labels(SHOPS.nutri, { cards: true })).toEqual(["Fichas antigas"]);
    expect(labels(SHOPS.nutri, {})).toEqual([]);
    expect(labels(SHOPS.mercado, { cards: true })).toEqual(["Clientes"]);
  });
  it("no app Android: sem Destaques e sem pagamento pendente", () => {
    expect(see(SHOPS.mercado, { inApp: true }).all.map((i) => i.href)).not.toContain("/painel/destaques");
    expect(see(SHOPS.mercado, { use: { pendingAds: 1 } }).all.find((i) => i.label === "Destaques")?.badge).toBe(1);
  });
  it("fichas de uma profissão antiga continuam à vista", () => {
    const m = see(store("pizzarias", { trade: "other", clientsTermsAt: new Date(0) }));
    expect(m.front[0]).toBe("Pacientes");
    expect([...m.front, ...m.rows]).toContain("Agenda");
  });
  it("a grade começa pelo que a profissão usa", () => {
    expect(see(SHOPS.psicologa).front.slice(0, 2)).toEqual(["Pedidos", "Serviços"]);
    expect(see(SHOPS.eletricista).front.slice(0, 2)).toEqual(["Clientes", "Trabalhos"]);
    expect(see(SHOPS.manicure).front).toContain("Trabalhos");
    expect(see(SHOPS.pastelaria).front).toContain("Impressora");
    expect(see(SHOPS.moda).front).toContain("Instagram");
  });
});

describe("Criar", () => {
  const labels = (k: string) => see(SHOPS[k]).create.map((a) => a.label);
  it("de quatro a cinco ações, com o caixa, sem frase", () => {
    for (const k of Object.keys(SHOPS)) {
      const list = see(SHOPS[k]).create;
      expect(list.length, k).toBeGreaterThanOrEqual(4);
      expect(list.length, k).toBeLessThanOrEqual(5);
      expect(new Set(list.map((a) => a.href)).size, k).toBe(list.length);
      expect(list.map((a) => a.href), k).toContain("/painel/caixa?novo=1");
      for (const a of list) expect(a.label.length, a.label).toBeLessThanOrEqual(20);
    }
  });
  it("a mais usada vem primeiro, na palavra da profissão", () => {
    expect(labels("psicologa").slice(0, 2)).toEqual(["Marcar consulta", "Novo paciente"]);
    expect(labels("nutri").slice(0, 2)).toEqual(["Marcar consulta", "Novo paciente"]);
    expect(labels("barbeiroHora")[0]).toBe("Marcar horário");
    expect(labels("barbeiro")).not.toContain("Marcar horário");
    expect(labels("moda")[0]).toBe("Novas peças");
    expect(labels("garagem")[0]).toBe("Novo veículo");
    expect(labels("pastelaria")[0]).toBe("Novo produto");
    expect(see(SHOPS.nutri).create[1].href).toBe("/painel/pacientes/novo");
  });
  it("foto de trabalho não é convite onde o conselho proíbe resultado", () => {
    for (const k of ["psicologa", "nutri", "clinica", "advogado"]) expect(see(SHOPS[k]).create.map((a) => a.href).join(), k).not.toContain("trabalhos");
  });
});

describe("profissão gravada que não existe mais", () => {
  it("vale o nome da loja, como se nada estivesse gravado", () => {
    expect(packOf({ trade: "psicologia", name: "Psicóloga Lia Duarte", categorySlug: "saude" })?.id).toBe("psico");
    expect(packOf({ trade: "other", name: "Psicóloga Lia Duarte", categorySlug: "saude" })).toBeNull();
  });
  it("conselho que proíbe: o kit já chega com a propaganda guardada", () => {
    expect(panelKit(SHOPS.psicologa, true).quiet).toContain("loyalty");
    expect(panelKit(SHOPS.barbeiro, true).quiet).toEqual([]);
    expect(parseBooking(SHOPS.psicologa.booking).mode).toBe("TIME");
  });
});
