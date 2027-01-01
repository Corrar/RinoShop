import { parseBooking } from "./booking";
import { KITS, kitOf, type KitStore, type QuietKey, type TabKey, type TradeKit } from "./trade-kits";
import { packOf } from "./trade-packs";
import { itemsTitle, storeKindOf } from "./verticals";

/** Liga o kit da profissão (lib/trade-kits.ts) às telas do painel que existem. Puro, sem servidor. */

/** O que buscar da loja para saber o kit dela */
export const panelStoreSelect = {
  trade: true,
  name: true,
  clientsTermsAt: true,
  categoryOther: true,
  serviceKind: true,
  offersServices: true,
  sellsVehicles: true,
  booking: true,
  category: { select: { slug: true } },
} as const;
export type PanelStore = Omit<KitStore, "categorySlug" | "timed"> & { category: { slug: string }; booking: unknown };

/** `clientsOn`: o cofre das fichas está pronto (clientsReady). Sem ele, a profissão fica só com o que já funciona */
export function panelKit({ category, booking, ...s }: PanelStore, clientsOn: boolean): TradeKit {
  const about = { ...s, categorySlug: category.slug };
  const timed = parseBooking(booking).mode === "TIME";
  const own = kitOf({ ...about, timed });
  // a mesma regra da nutricionista vale para toda profissão em que o conselho não aceita preço como propaganda
  const kit = own.quiet.length === 0 && packOf({ ...about, timed })?.careful.noPromo ? { ...own, quiet: KITS.nutri.quiet } : own;
  // o mesmo nome do título da página, também na garagem que presta serviço
  const items = itemsTitle(storeKindOf(about));
  if (!kit.people || clientsOn) return { ...kit, items };
  // quem só tem fichas de uma profissão antiga fica com a barra e os atalhos do ramo de agora
  if (!kit.tabs.includes("clients")) return { ...kit, items, people: null };
  return { ...kit, items, tabs: ["agenda", "orders"], shortcuts: ["agenda", "hours", "services", "share", "printer", "team"], people: null };
}

export const TAB_HREF: Record<TabKey, string> = {
  orders: "/painel/pedidos",
  agenda: "/painel/agenda",
  items: "/painel/produtos",
  vehicles: "/painel/veiculos",
  clients: "/painel/pacientes",
  customers: "/painel/clientes",
};

/** A indicação não tem item próprio: mora dentro de Cupons */
const QUIET_AREA: Record<QuietKey, string> = {
  coupons: "/painel/cupons",
  referral: "/painel/cupons",
  deal: "/painel/promocoes",
  loyalty: "/painel/fidelidade",
  ads: "/painel/destaques",
};
/** O que a loja tem ligado ou no ar */
export type InUse = Partial<Record<QuietKey | "works" | "couriers", boolean>>;

/** Telas que saem da vista neste kit. O que está em uso fica, para a pessoa poder desligar */
export function hiddenAreas(kit: TradeKit, on: InUse): string[] {
  const used = new Set(kit.quiet.filter((k) => on[k]).map((k) => QUIET_AREA[k]));
  const areas = new Set(kit.quiet.map((k) => QUIET_AREA[k]).filter((a) => !used.has(a)));
  // foto de resultado de paciente não pode ser propaganda
  if (kit.id === "nutri" && !on.works) areas.add("/painel/trabalhos");
  // consulta não sai para entrega
  if (kit.id === "nutri" && !on.couriers) areas.add("/painel/motoboys");
  return [...areas];
}
export const isShown = (href: string, hidden: readonly string[]): boolean => !hidden.some((a) => href === a || href.startsWith(`${a}/`));
