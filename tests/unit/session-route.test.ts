/** /api/sessao: a página aberta pergunta de quem é a sessão, para tirar da tela o que era de quem saiu. */
import { expect, it, vi } from "vitest";

const now = vi.hoisted(() => ({ user: null as object | null }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => now.user }));
const { GET } = await import("@/app/api/sessao/route");

it("diz só a conta, sem nenhum outro dado, e não fica em cache", async () => {
  now.user = { id: "ana", name: "Ana", email: "ana@teste.local", phone: "18999990000" };
  const r = await GET();
  expect(await r.json()).toEqual({ account: "ana" });
  expect(r.headers.get("cache-control")).toBe("private, no-store");
});
it("sessão vencida, derrubada ou conta excluída: ninguém", async () => {
  now.user = null;
  const r = await GET();
  expect(r.status).toBe(200);
  expect(await r.json()).toEqual({ account: null });
});
