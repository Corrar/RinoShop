/** Confirmar "guardar na minha conta" troca a tela de confirmação pela próxima: um Voltar leva ao pedido. */
import { describe, expect, it, vi } from "vitest";

const now = vi.hoisted(() => ({ user: null as { id: string } | null, ok: true }));
// fora de uma ação de verdade o Next troca a entrada; dentro dela, sem dizer nada, ele empilha outra
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  redirect: (to: string, how = "push") => {
    throw Object.assign(new Error("redirect"), { digest: `NEXT_REDIRECT;${how};${to}` });
  },
}));
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => now.user }));
vi.mock("@/lib/ratings", () => ({ reviewTarget: async () => (now.ok ? { ok: true, slug: "loja" } : { ok: false }) }));
vi.mock("@/lib/claim-order", () => ({ claimOrder: async () => ({ ok: now.ok }) }));

const { claimAndReview } = await import("@/app/(site)/pedido/[id]/avaliar/actions");
const { saveOrderToAccount } = await import("@/app/(site)/pedido/[id]/guardar/actions");

/** como e para onde a ação manda: ["replace", "/loja/…"] */
async function sent(action: (fd: FormData) => Promise<void>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries({ id: "p1", t: "tok", nota: "4" })) fd.set(k, v);
  const digest = await action(fd).then(
    () => "",
    (e: { digest?: string }) => e.digest ?? "",
  );
  return digest.split(";").slice(1, 3);
}

describe("a confirmação não fica no histórico", () => {
  it("guardar e avaliar", async () => {
    now.user = { id: "ana" };
    now.ok = true;
    expect(await sent(claimAndReview)).toEqual(["replace", "/loja/loja?avaliar=p1&nota=4#avaliacoes"]);
    now.ok = false;
    expect(await sent(claimAndReview)).toEqual(["replace", "/pedido/p1?t=tok&avaliar=indisponivel"]);
  });
  it("só guardar", async () => {
    now.user = { id: "ana" };
    now.ok = true;
    const [how, to] = await sent(saveOrderToAccount);
    expect([how, to.split("?")[0]]).toEqual(["replace", "/pedido/p1"]);
  });
  it("a sessão venceu com a confirmação aberta: entrar também entra no lugar dela", async () => {
    now.user = null;
    for (const action of [claimAndReview, saveOrderToAccount]) expect((await sent(action))[0]).toBe("replace");
  });
});
