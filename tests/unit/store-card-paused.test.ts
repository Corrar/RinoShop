import { describe, expect, it } from "vitest";
import { NO_HOURS_LABEL, groupByOpen, openNow, openWord } from "@/lib/hours";
import { applyStoreFilters, toStoreCard, type StoreCardRow } from "@/lib/queries/public";

/* A loja pausa os pedidos pelo app: na lista ela não pode aparecer como "aberta, 30–40 min" */

// sábado, 26/12/2026, 14:00 em Brasília
const NOW = new Date("2026-12-26T17:00:00.000Z");
const ALL_DAY = JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, [["08:00", "22:00"]]])));

const row = (over: Partial<StoreCardRow> = {}): StoreCardRow =>
  ({
    id: "l1",
    slug: "loja",
    name: "Loja",
    tagline: "",
    logoUrl: null,
    coverUrl: null,
    brandColor: "#000000",
    verified: false,
    ratingAvg: 0,
    ratingCount: 0,
    neighborhood: "Centro",
    deliveryAvailable: true,
    deliveryFee: 500,
    deliveryTimeMin: 30,
    deliveryTimeMax: 40,
    priceLevel: 2,
    openingHours: ALL_DAY,
    state: "SP",
    createdAt: new Date("2026-01-01T00:00:00Z"),
    category: { slug: "lanches", name: "Lanches", color: "#000000", icon: "x" },
    extraCategory: null,
    pickupAvailable: true,
    sellsVehicles: false,
    address: "",
    latitude: null,
    longitude: null,
    acceptingOrders: true,
    pausedUntil: null,
    _count: { coupons: 0, products: 5 },
    ...over,
  }) as StoreCardRow;

const card = (over?: Partial<StoreCardRow>) => toStoreCard(row(over), NOW);

describe("loja com os pedidos pausados", () => {
  it("recebendo pedidos: aberta, sem pausa", () => {
    expect(card()).toMatchObject({ open: true, paused: false, pausedLabel: null });
  });

  it("pausa com hora marcada: diz quando volta", () => {
    const c = card({ acceptingOrders: false, pausedUntil: new Date("2026-12-26T17:40:00Z") });
    expect(c).toMatchObject({ open: true, paused: true, pausedLabel: "volta às 14:40" });
    expect(openNow(c)).toBe(false);
    expect(openWord(c)).toBe("Pedidos pausados");
  });

  it("pausa sem hora: pausada, sem prometer horário", () => {
    expect(card({ acceptingOrders: false })).toMatchObject({ paused: true, pausedLabel: null });
  });

  it("a hora marcada já passou: voltou sozinha", () => {
    expect(card({ acceptingOrders: false, pausedUntil: new Date("2026-12-26T16:59:00Z") })).toMatchObject({ paused: false, pausedLabel: null });
  });

  it("fechada pelo horário vale mais que a pausa", () => {
    const night = toStoreCard(row({ acceptingOrders: false }), new Date("2026-12-27T03:30:00Z"));
    expect(night).toMatchObject({ open: false, paused: false });
    expect(openWord(night)).toBe("Fechada");
  });

  it("sem horário informado também mostra a pausa", () => {
    const c = card({ openingHours: "{}", acceptingOrders: false });
    expect(c).toMatchObject({ open: false, openLabel: NO_HOURS_LABEL, paused: true });
    expect(openWord(c)).toBe("Pedidos pausados");
  });

  it("garagem sem produtos não recebe pedido pelo app: a pausa não diz nada", () => {
    expect(card({ sellsVehicles: true, acceptingOrders: false, _count: { coupons: 0, products: 0 } })).toMatchObject({ paused: false });
  });
});

describe("listas com loja pausada", () => {
  const open = { ...card(), id: "aberta" };
  const paused = { ...card({ acceptingOrders: false }), id: "pausada" };
  const unknown = { ...card({ openingHours: "{}" }), id: "sem-horario" };
  const closed = { ...toStoreCard(row({ openingHours: JSON.stringify({ "1": [["08:00", "12:00"]] }) }), NOW), id: "fechada" };

  it("'abertas agora' não traz quem está com os pedidos pausados", () => {
    expect(applyStoreFilters([paused, open], { open: true }).map((s) => s.id)).toEqual(["aberta"]);
  });

  it("abertas primeiro: a pausada vem depois", () => {
    expect(applyStoreFilters([paused, open], { openFirst: true }).map((s) => s.id)).toEqual(["aberta", "pausada"]);
  });

  it("grupos: abertas, sem horário, pausadas e fechadas", () => {
    const g = groupByOpen([closed, paused, unknown, open]);
    expect(g.open.map((s) => s.id)).toEqual(["aberta"]);
    expect(g.unknown.map((s) => s.id)).toEqual(["sem-horario"]);
    expect(g.paused.map((s) => s.id)).toEqual(["pausada"]);
    expect(g.closed.map((s) => s.id)).toEqual(["fechada"]);
  });
});
