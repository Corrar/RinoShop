/** Equipe da loja com a sessão vencida: depois de entrar na conta, a pessoa cai no que ia abrir, não só no quadro. */
import { describe, expect, it, vi } from "vitest";
import TeamStorePage from "@/app/equipe/[slug]/page";
import TeamPrintPage from "@/app/equipe/[slug]/pedido/[id]/imprimir/page";
import { destination, safeNext } from "@/app/(auth)/safe-next";

// sem sessão: nenhum cookie; e o redirect vira erro com o endereço, para o teste ler
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  redirect: (to: string) => {
    throw new Error(to);
  },
}));

/** onde a pessoa cai depois de entrar, a partir da tela que ela tentou abrir */
async function afterLogin(page: Promise<unknown>) {
  const login = await page.then(
    () => "",
    (e: Error) => e.message,
  );
  expect(login).toMatch(/^\/entrar\?next=/);
  return destination("CUSTOMER", safeNext(new URL(login, "https://vitraa.com.br").searchParams.get("next")));
}
const board = (query: Record<string, string>) => afterLogin(TeamStorePage({ params: Promise.resolve({ slug: "doce-lar" }), searchParams: Promise.resolve(query) }));

describe("entrar na conta e voltar", () => {
  it("o aviso de pedido novo abre o pedido anunciado", async () => {
    expect(await board({ pedido: "cm123456789" })).toBe("/equipe/doce-lar?pedido=cm123456789");
  });

  it("sem pedido no endereço, volta para o quadro", async () => {
    expect(await board({})).toBe("/equipe/doce-lar");
  });

  it("a comanda aberta para imprimir volta para a comanda", async () => {
    const page = TeamPrintPage({ params: Promise.resolve({ slug: "doce-lar", id: "cm123456789" }), searchParams: Promise.resolve({}) });
    expect(await afterLogin(page)).toBe("/equipe/doce-lar/pedido/cm123456789/imprimir");
  });
});
