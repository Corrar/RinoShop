/** Aba Motoboys do painel: a loja que já está na rede também acha "Antes de contratar" e quem responde pelo quê. */
import { isValidElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ requireMerchant: async () => ({ user: { id: "u" }, store: { id: "s", slug: "loja", state: "SP", city: "Rinópolis" } }) }));
vi.mock("@/lib/courier/cases", () => ({ ownCases: async () => [] }));
vi.mock("@/lib/courier/queries-store", () => ({
  storeEntry: async () => ({ state: "ALLOWED", canHire: true, message: null }),
  storeToday: async () => ({ today: [], pending: [], next: [] }),
  storeJobs: async () => ({ open: [], invites: [] }),
  storeRiders: async () => ({ groups: [], city: "Rinópolis" }),
  pastDeals: async () => [],
}));
vi.mock("@/app/painel/motoboys/actions", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
const { default: Page } = await import("@/app/painel/motoboys/page");
const { BeforeHiring } = await import("@/components/painel/courier/before-hiring");

/** os avisos que a página põe, sem desenhar as partes que buscam no banco */
function notices(node: ReactNode): unknown[] {
  if (Array.isArray(node)) return node.flatMap(notices);
  if (!isValidElement<{ children?: ReactNode }>(node)) return [];
  return [...(node.type === BeforeHiring ? [node.props] : []), ...notices(node.props.children)];
}
const on = async (aba?: string) => notices(await Page({ searchParams: Promise.resolve({ aba }) }));

describe("antes de contratar, para quem já entrou", () => {
  it("fica guardado no fim da aba Motoboys, e só nela", async () => {
    expect(await on("motoboys")).toEqual([{ closed: true }]);
    expect(await on()).toEqual([]);
    expect(await on("vagas")).toEqual([]);
  });
});
