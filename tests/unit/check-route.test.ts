/** /api/conferir-item: só com sessão, só o tamanho de um item, e a mesma resposta da ação. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const user = vi.fn();
const check = vi.fn();
vi.mock("@/lib/auth", () => ({ getCurrentUser: () => user() }));
vi.mock("@/app/painel/produtos/check-actions", () => ({ checkItemDraft: (i: unknown) => check(i) }));
import { POST } from "@/app/api/conferir-item/route";

const send = (body: string, size = body.length, origin = "http://x") => POST(new Request("http://x/api/conferir-item", { method: "POST", body, headers: { "content-length": String(size), host: "x", origin } }));

describe("conferir antes de salvar", () => {
  beforeEach(() => {
    user.mockResolvedValue({ id: "u" });
    check.mockReset().mockResolvedValue({ verdict: { ok: true } });
  });
  it("sem sessão: 401, sem conferir", async () => {
    user.mockResolvedValue(null);
    expect((await send("{}")).status).toBe(401);
    expect(check).not.toHaveBeenCalled();
  });
  it("de outro site: 403, sem gastar a conferência da loja", async () => {
    expect((await send("{}", 2, "http://outro")).status).toBe(403);
    expect(check).not.toHaveBeenCalled();
  });
  it("grande demais ou que não é JSON: 400", async () => {
    expect((await send("{}", 200_001)).status).toBe(400);
    expect((await send("oi")).status).toBe(400);
    expect((await send("null")).status).toBe(400);
    expect(check).not.toHaveBeenCalled();
  });
  it("devolve o veredito", async () => {
    const r = await send('{"name":"Fatia"}');
    expect(check).toHaveBeenCalledWith({ name: "Fatia" });
    expect(await r.json()).toEqual({ verdict: { ok: true } });
  });
});
