import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { STORE_FIELDS, changedFields, hiddenFields, onlyChanged, readChanged, savedFields, secondCategory, type StoreField } from "@/lib/store-save";

/** o que updateStore monta com o formulário inteiro (tela aberta desde cedo: valores antigos) */
const OLD_FORM = {
  name: "Loja da Ana",
  tagline: "",
  description: "",
  categoryId: "c1",
  extraCategoryId: null,
  logoUrl: null,
  coverUrl: "/uploads/capa-nova.webp",
  brandColor: "#112233",
  whatsapp: "18997123456",
  phone: null,
  instagram: null,
  facebook: null,
  tiktok: null,
  youtube: null,
  website: null,
  email: null,
  pixKey: "chave-antiga@teste.vitraa",
  payments: "PIX,CARD",
  address: "Rua A, 1",
  neighborhood: "Centro",
  deliveryAvailable: true,
  deliveryFee: 500,
  deliveryZones: [],
  deliveryZonesOnly: false,
  deliveryTimeMin: 30,
  deliveryTimeMax: 50,
  pickupAvailable: true,
  acceptsScheduled: false,
  offersServices: false,
  catalogOnRequest: false,
  sellsVehicles: false,
  trade: null,
  serviceKind: "other",
  serviceAgenda: {},
  booking: { mode: "PERIOD" },
  priceLevel: 2,
  tags: "",
  openingHours: '{"1":[["08:00","18:00"]]}',
};
const save = (...keys: StoreField[]) => onlyChanged(OLD_FORM, new Set(keys));

describe("salvar um assunto de Minha loja não devolve valor antigo dos outros", () => {
  it("mudou só a capa: a chave Pix e o horário antigos da tela não vão para o banco", () => {
    expect(save("cover")).toEqual({ coverUrl: "/uploads/capa-nova.webp" });
  });

  it("cada campo leva a coluna dele, com outro nome quando é o caso", () => {
    expect(save("hours")).toEqual({ openingHours: OLD_FORM.openingHours });
    expect(save("color", "logo", "garage")).toEqual({ brandColor: "#112233", logoUrl: null, sellsVehicles: false });
    // mudou a taxa: o ligado/desligado da entrega fica como está no banco
    expect(save("fee")).toEqual({ deliveryFee: 500 });
    expect(save("delivery")).toEqual({ deliveryAvailable: true });
    expect(save("agenda")).toEqual({ serviceAgenda: {} });
  });

  it("o que só faz sentido junto vai junto: endereço, tempos, bairros com taxa e categorias", () => {
    const place = { address: "Rua A, 1", neighborhood: "Centro" };
    expect(save("address")).toEqual(place);
    expect(save("neighborhood")).toEqual(place);
    // o ponto do GPS é o deste endereço
    expect(save("gps")).toEqual(place);
    expect(save("tMax")).toEqual({ deliveryTimeMin: 30, deliveryTimeMax: 50 });
    // "só entrego nos bairros com taxa" marcado antes de colocar o primeiro bairro
    expect(save("zones")).toEqual({ deliveryZones: [], deliveryZonesOnly: false });
    expect(save("categoryId")).toEqual({ categoryId: "c1", extraCategoryId: null });
    expect(save("extraCategoryId")).toEqual({ extraCategoryId: null });
  });

  it("sem a lista (tela aberta antes da mudança) grava tudo, como sempre foi; lista vazia não grava nada", () => {
    expect(onlyChanged(OLD_FORM, null)).toEqual(OLD_FORM);
    expect(save()).toEqual({});
  });

  it("todas as colunas do salvar têm um campo na lista, e coluna nova que ninguém ligou a um campo continua sendo gravada", () => {
    expect(onlyChanged(OLD_FORM, new Set(STORE_FIELDS))).toEqual(OLD_FORM);
    expect(onlyChanged({ ...OLD_FORM, colunaNova: 1 }, new Set<StoreField>(["cover"]))).toEqual({ coverUrl: OLD_FORM.coverUrl, colunaNova: 1 });
  });

  it("lê a lista que a tela mandou", () => {
    expect(readChanged(null)).toBeNull();
    expect(readChanged("")).toEqual(new Set());
    expect(readChanged("cover,hours")).toEqual(new Set(["cover", "hours"]));
    // nome que não existe (ou do próprio JavaScript) não vale nada
    expect(readChanged("cover,constructor,verified,ownerId")).toEqual(new Set(["cover"]));
  });
});

describe("o que mudou na tela desde o último salvar", () => {
  const values = Object.fromEntries(STORE_FIELDS.map((k) => [k, ""])) as Record<StoreField, unknown>;
  const none: StoreField[] = [];

  it("compara pelo conteúdo (listas e horários)", () => {
    const saved = { ...values, hours: { 1: [["08:00", "18:00"]] }, payments: ["PIX"] };
    expect(changedFields(saved, { ...saved, hours: { 1: [["08:00", "18:00"]] }, payments: ["PIX"] }, none)).toEqual([]);
    expect(changedFields(saved, { ...saved, hours: { 1: [["09:00", "18:00"]] }, cover: "/uploads/x.webp" }, none).sort()).toEqual(["cover", "hours"]);
  });

  it("depois de salvar, só o que foi enviado passa a ser o salvo", () => {
    const now = { ...values, cover: "/uploads/x.webp" };
    const after = savedFields(values, now, changedFields(values, now, none));
    expect(changedFields(after, now, none)).toEqual([]);
    // mudou outra coisa durante o "Salvando…"
    expect(changedFields(after, { ...now, name: "Outra" }, none)).toEqual(["name"]);
  });

  it("campo que saiu da tela não foi enviado: volta para a lista quando aparece de novo", () => {
    const saved = { ...values, delivery: true, fee: "5,00" };
    const shown = (delivery: boolean) => hiddenFields({ delivery, service: false, timeBooking: false, gps: false });
    // muda a taxa, desliga a entrega e salva: o servidor não recebe a taxa
    const off = { ...saved, delivery: false, fee: "8,00" };
    expect(changedFields(saved, off, shown(false))).toEqual(["delivery"]);
    const after = savedFields(saved, off, ["delivery"]);
    expect(changedFields(after, off, shown(false))).toEqual([]);
    // religou: a tela mostra 8,00 e é 8,00 que tem de ser gravado
    expect(changedFields(after, { ...off, delivery: true }, shown(true)).sort()).toEqual(["delivery", "fee"]);
  });

  it("sabe quais campos a tela não está mostrando", () => {
    const h = (s: Partial<Parameters<typeof hiddenFields>[0]>) => hiddenFields({ delivery: true, service: false, timeBooking: false, gps: true, ...s }).sort();
    expect(h({})).toEqual(["agenda", "booking", "serviceKind", "trade"]);
    expect(h({ delivery: false, gps: false })).toEqual(["agenda", "booking", "fee", "gps", "serviceKind", "tMax", "tMin", "trade", "zones", "zonesOnly"]);
    // horário marcado esconde a agenda por período
    expect(h({ service: true })).toEqual(["scheduled"]);
    expect(h({ service: true, timeBooking: true })).toEqual(["agenda", "scheduled"]);
  });

  it("a tela manda a lista junto com o formulário", () => {
    const form = readFileSync(join(process.cwd(), "src/components/painel/store-form.tsx"), "utf8");
    expect(form.includes('<input type="hidden" name="changed" value={changed.join(",")} />')).toBe(true);
  });

  it("segunda categoria que virou a principal: sai na hora e volta a ser gravada na troca seguinte", () => {
    const screen = (main: string) => ({ ...values, categoryId: main, extraCategoryId: secondCategory(main, "pizzarias") });
    const none: StoreField[] = [];
    const start = screen("lanches");
    const same = screen("pizzarias");
    expect(same.extraCategoryId).toBe("");
    const first = changedFields(start, same, none);
    const saved = savedFields(start, same, first);
    expect(changedFields(saved, screen("restaurantes"), none).sort()).toEqual(["categoryId", "extraCategoryId"]);
  });
});
