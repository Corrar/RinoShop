/** Loja que não informou o horário: a ficha não diz "Fechado" no mapa nem manda chamar num WhatsApp que não existe. */
import { createElement as h, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NO_HOURS_LABEL } from "@/lib/hours";
import type { StoreContacts, StoreInfoData } from "@/components/site/store/types";

const page = vi.hoisted(() => ({ store: {} as Record<string, unknown>, map: undefined as unknown }));
vi.mock("@/components/site/cart/cart-context", () => ({ useStorePage: () => ({ infoOpen: true, closeInfo() {}, store: page.store, toast() {} }) }));
vi.mock("@/components/site/store/sheet", () => ({ Sheet: ({ children }: { children: ReactNode }) => children, SheetHeader: () => null }));
vi.mock("@/components/site/store/store-map", () => ({ StoreMap: (p: { open: unknown }) => ((page.map = p.open), null) }));
import { InfoSheet } from "@/components/site/store/info-sheet";

const contacts: StoreContacts = { whatsapp: null, phone: null, phoneLabel: null, whatsappLabel: null, websiteLabel: null, maps: null, socials: [], website: null };
const render = (over: { open?: boolean; openLabel?: string } = {}, c: Partial<StoreContacts> = {}) => {
  page.store = { id: "s", slug: "s", name: "Loja", kind: "retail", source: "DIRECT", open: false, openLabel: NO_HOURS_LABEL, deliveryAvailable: false, deliveryZones: [], pickupAvailable: true, payments: [], ...over };
  const info = { address: "Rua A", description: "", todayIdx: 1, hours: {}, since: "", priceLevel: 1, contacts: { ...contacts, ...c }, geo: { lat: -21, lng: -50 }, street: "Rua A", neighborhood: "Centro" } as StoreInfoData;
  return renderToStaticMarkup(h(InfoSheet, { info, tags: [] }));
};

describe("horário não informado na ficha da loja", () => {
  beforeEach(() => void (page.map = undefined));

  it("o mapa não diz se está aberta ou fechada", () => {
    render();
    expect(page.map).toBeNull();
    render({ open: true, openLabel: "Aberto até 22:00" });
    expect(page.map).toBe(true);
    render({ openLabel: "Abre amanhã às 08:00" });
    expect(page.map).toBe(false);
  });

  it("sugere só o contato que a loja tem", () => {
    expect(render({}, { whatsapp: "https://wa.me/55", phone: "tel:1" })).toContain("A loja ainda não informou. Chame no WhatsApp para confirmar.");
    const phone = render({}, { phone: "tel:1" });
    expect(phone).toContain("A loja ainda não informou. Ligue para confirmar.");
    expect(phone).not.toContain("Chame no WhatsApp");
    const none = render();
    expect(none).toContain("A loja ainda não informou.");
    expect(none).not.toMatch(/para confirmar/);
  });
});

describe("taxa por bairro na ficha da loja", () => {
  const zones = (fee: number | null) => ({ deliveryAvailable: true, deliveryFee: fee, deliveryZonesOnly: false, deliveryZones: [{ name: "Centro", fee: 0 }] });
  it("bairro grátis e o resto a combinar: não repete 'conforme o bairro'", () => {
    const html = render(zones(null) as object);
    expect(html.match(/conforme o bairro/g)).toHaveLength(1);
  });
  it("com valores, continua dizendo que depende do bairro", () => expect(render(zones(500) as object)).toContain(", conforme o bairro"));
});
