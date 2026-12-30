/** O pacote para o cliente: o cartão na tela do pedido e as linhas da agenda. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { sameSnapshot } from "@/components/site/order-tracker";
import { PackCard } from "@/components/site/slot/pack-card";
import { againHref, followed, itemKey, myEvents, whatText, type MyAgendaItem } from "@/lib/my-agenda";

const NOW = new Date("2027-01-10T12:00:00Z");
const TZ = "America/Sao_Paulo" as const;
const visit = (n: number, day: string, over: object = {}) => ({ id: `v${n}`, slot: `${day}|15:00`, minutes: 60, professionalName: null, done: false, n, ...over });
const card = (pack: object) => renderToStaticMarkup(createElement(PackCard, { pack: { word: ["consulta", "consultas"], of: 6, own: 1, visits: [], ...pack } as never, now: NOW, tz: TZ }));
const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const item = (over: Partial<MyAgendaItem> = {}): MyAgendaItem => ({ orderId: "o1", enrollmentId: null, day: "2027-02-01", time: "15:00", period: null, minutes: 60, tz: TZ, store: { id: "s", slug: "s", name: "Loja", logoUrl: null, brandColor: "#000", address: "", open: true }, services: "Acompanhamento", productId: "p", lines: 1, professional: "Ana", status: "ACCEPTED", mode: null, ...over });

describe("cartão na tela do pedido", () => {
  it("dia, hora e 2 de 6, na palavra do ramo", () => {
    const h = text(card({ visits: [visit(2, "2027-02-01", { professionalName: "Ana" })] }));
    for (const t of ["Suas consultas", "15:00 às 16:00", "com Ana", "2 de 6"]) expect(h).toContain(t);
    expect(text(card({ word: ["corte", "cortes"], visits: [visit(2, "2027-02-01")] }))).toContain("Seus cortes");
  });
  it("sem número combinado não inventa; sem consulta marcada, nada aparece", () => {
    expect(text(card({ of: null, visits: [visit(2, "2027-02-01", { n: null })] }))).not.toMatch(/ de \d/);
    expect(card({ visits: [] })).toBe("");
  });
  it("muitas: as próximas primeiro, com Ver todas", () => {
    const many = [visit(1, "2027-01-02"), ...["02-01", "03-01", "04-01", "05-01", "06-01"].map((d, i) => visit(i + 2, `2027-${d}`))];
    const h = text(card({ visits: many }));
    expect(h).toContain("2 de 6");
    expect(h).not.toContain("1 de 6");
    expect(h).toContain("Ver todas");
  });
  it("todas passaram: continua mostrando", () => {
    expect(text(card({ visits: [visit(2, "2027-01-02", { done: true })] }))).toContain("2 de 6");
  });
});

it("a consulta mudou sem o pedido mudar: a tela troca", () => {
  const snap = (slot: string) => ({ updatedAt: "1", pack: { word: ["consulta", "consultas"], of: 6, own: 1, visits: [visit(2, slot)] } }) as never;
  expect(sameSnapshot(snap("2027-02-01"), snap("2027-02-01"))).toBe(true);
  expect(sameSnapshot(snap("2027-02-01"), snap("2027-02-02"))).toBe(false);
});

describe("linha da agenda", () => {
  const own = item({ day: "2027-01-05", pack: { n: 1, of: 6 } });
  const second = item({ visitId: "v2", pack: { n: 2, of: 6 } });
  it("diz qual é, e cada uma tem a sua chave", () => {
    expect(whatText(second)).toBe("Acompanhamento · 2 de 6 · com Ana");
    expect(whatText(item({ professional: null }))).toBe("Acompanhamento");
    expect([own, second].map(itemKey)).toEqual(["o1", "v2"]);
    expect(myEvents([own, second], {}, NOW).map((e) => e.id)).toEqual(["o1", "v2"]);
  });
  it("Marcar de novo não oferece comprar outro pacote", () => {
    expect(againHref(item({ visitId: "v2" }), true)).toBeNull();
    expect(againHref(own, true)).toBeNull();
    expect(againHref(item(), true)).not.toBeNull();
  });
  it("consulta o pedido uma vez só, com as consultas dele", () => {
    expect(followed([own, second, item({ orderId: "o2", status: "NEW" }), item({ orderId: "o3", day: "2027-01-02" })], NOW)).toEqual([
      { id: "o1", status: "ACCEPTED", scheduledAhead: false, slot: "2027-01-05|15:00", visits: [{ id: "v2", slot: "2027-02-01|15:00" }] },
      { id: "o2", status: "NEW", scheduledAhead: false, slot: "2027-02-01|15:00", visits: [] },
    ]);
    // faltou à primeira: o pedido não tem linha própria, e a situação dele não se compara
    expect(followed([second], NOW)).toEqual([{ id: "o1", scheduledAhead: false, visits: [{ id: "v2", slot: "2027-02-01|15:00" }] }]);
  });
});
