/** Envio pelo Resend: a chave de idempotência evita o e-mail repetido quando a resposta demora e quem chamou tenta de novo. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/settings", () => ({ getSettings: async () => ({ supportEmail: "" }) }));
const { sendEmail } = await import("@/lib/email");

const calls: RequestInit[] = [];
let answer: () => Response;
beforeEach(() => {
  calls.length = 0;
  answer = () => Response.json({ id: "1" });
  vi.stubEnv("RESEND_API_KEY", "chave");
  vi.stubEnv("EMAIL_FROM", "Vitraa <a@teste.vitraa>");
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    calls.push(init);
    return answer();
  });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const send = (key?: string) => sendEmail("b@teste.vitraa", "Oi", "<p>Oi</p>", "Oi", key);
const header = () => new Headers(calls[0].headers).get("idempotency-key");

describe("sendEmail: chave de idempotência", () => {
  it("vai no cabeçalho Idempotency-Key; sem chave, sem cabeçalho", async () => {
    expect(await send("pedido-1")).toBe(true);
    expect(header()).toBe("pedido-1");
    calls.length = 0;
    expect(await send()).toBe(true);
    expect(header()).toBeNull();
  });

  it("a chave já foi usada com outro texto: o e-mail já saiu, não é falha", async () => {
    answer = () => Response.json({ name: "invalid_idempotent_request" }, { status: 409 });
    expect(await send("pedido-1")).toBe(true);
  });

  it("outra tentativa ainda em andamento, ou erro do provedor: falha", async () => {
    answer = () => Response.json({ name: "concurrent_idempotent_requests" }, { status: 409 });
    expect(await send("pedido-1")).toBe(false);
    answer = () => new Response("erro", { status: 500 });
    expect(await send("pedido-1")).toBe(false);
  });
});
