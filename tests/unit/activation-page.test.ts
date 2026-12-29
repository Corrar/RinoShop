/** Ativação das lojas (admin): o filtro "Sem produtos". */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const { activationRows } = vi.hoisted(() => ({ activationRows: vi.fn() }));
vi.mock("@/lib/auth", () => ({ requireAdmin: vi.fn() }));
vi.mock("@/lib/queries/readiness", () => ({ activationRows }));

import ActivationPage from "@/app/admin/lojas/ativacao/page";

const row = (name: string, over: object = {}) => ({
  id: name, slug: name, name, city: "Osvaldo Cruz", createdAt: new Date(), daysSince: 3, checklist: { items: [], done: 0, total: 8 },
  orders: 0, lastOrderAt: null, stalled: false, noProducts: false, whatsappHref: null, ...over,
});
const html = async (query: Record<string, string>) =>
  renderToStaticMarkup(await ActivationPage({ params: Promise.resolve({}), searchParams: Promise.resolve(query) }));

describe("filtros da ativação", () => {
  it("Sem produtos: conta e mostra só elas", async () => {
    activationRows.mockResolvedValue([row("Loja Vazia", { noProducts: true }), row("Loja Parada", { stalled: true }), row("Loja Cheia")]);
    const all = await html({});
    expect(all).toMatch(/href="\/admin\/lojas\/ativacao\?semprodutos=1"[^>]*>Sem produtos<span[^>]*>1</);
    for (const name of ["Loja Vazia", "Loja Parada", "Loja Cheia"]) expect(all).toContain(name);
    const none = await html({ semprodutos: "1" });
    expect(none).toContain("Loja Vazia");
    expect(none).not.toMatch(/Loja Parada|Loja Cheia/);
    expect(none).toMatch(/aria-current="page"[^>]*>Sem produtos/);
    expect(await html({ paradas: "1" })).not.toMatch(/Loja Vazia|Loja Cheia/);
  });

  it("nenhuma sem produtos: diz isso", async () => {
    activationRows.mockResolvedValue([row("Loja Cheia")]);
    expect(await html({ semprodutos: "1" })).toContain("Nenhuma loja sem produtos");
  });

  it("Itens a conferir: a conta da loja, o filtro e a mensagem pronta", async () => {
    activationRows.mockResolvedValue([row("Loja Doce", { itemProblems: 2, itemsHref: "https://wa.me/5518999990000?text=Oi" }), row("Loja Cheia", { itemProblems: 0 })]);
    const all = await html({});
    expect(all).toMatch(/href="\/admin\/lojas\/ativacao\?conferir=1"[^>]*>Itens a conferir<span[^>]*>1</);
    expect(all).toContain("2 itens parecem cadastrados do jeito errado");
    expect(all).toMatch(/href="https:\/\/wa\.me[^"]*"[^>]*>(<svg.*?<\/svg>)? ?Mandar mensagem/);
    const some = await html({ conferir: "1" });
    expect(some).toContain("Loja Doce");
    expect(some).not.toContain("Loja Cheia");
  });
});
