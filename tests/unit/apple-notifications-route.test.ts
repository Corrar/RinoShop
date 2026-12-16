/**
 * Rota que recebe os avisos da Apple: lê o JWT do corpo (JSON ou formulário),
 * confere e repassa; aviso inválido não mexe em nada.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const verifyAppleEvent = vi.fn();
const appleAccountEvent = vi.fn();
let enabled = true;
vi.mock("@/lib/oauth", () => ({ verifyAppleEvent: (p: string) => verifyAppleEvent(p), providerEnabled: () => enabled }));
vi.mock("@/lib/social-login", () => ({ appleAccountEvent: (e: unknown) => appleAccountEvent(e) }));

import { POST } from "@/app/api/apple/notificacoes/route";

const req = (body: string, type = "application/json") =>
  new Request("http://localhost/api/apple/notificacoes", { method: "POST", body, headers: { "content-type": type } });

beforeEach(() => {
  enabled = true;
  verifyAppleEvent.mockReset();
  appleAccountEvent.mockReset();
});

describe("POST /api/apple/notificacoes", () => {
  it("aviso válido em JSON é repassado e responde 200", async () => {
    verifyAppleEvent.mockResolvedValue({ type: "consent-revoked", sub: "a-1" });
    appleAccountEvent.mockResolvedValue("unlinked");
    const res = await POST(req(JSON.stringify({ payload: "jwt-1" })));
    expect(res.status).toBe(200);
    expect(verifyAppleEvent).toHaveBeenCalledWith("jwt-1");
    expect(appleAccountEvent).toHaveBeenCalledWith({ type: "consent-revoked", sub: "a-1" });
  });

  it("também aceita formulário", async () => {
    verifyAppleEvent.mockResolvedValue({ type: "email-disabled", sub: "a-2" });
    appleAccountEvent.mockResolvedValue("ignored");
    const res = await POST(req("payload=jwt-2", "application/x-www-form-urlencoded"));
    expect(res.status).toBe(200);
    expect(verifyAppleEvent).toHaveBeenCalledWith("jwt-2");
  });

  it("assinatura inválida ou corpo vazio: 400 e nada muda", async () => {
    verifyAppleEvent.mockRejectedValue(new Error("assinatura"));
    expect((await POST(req(JSON.stringify({ payload: "x" })))).status).toBe(400);
    expect((await POST(req("{}"))).status).toBe(400);
    expect(appleAccountEvent).not.toHaveBeenCalled();
  });

  it("sem Apple configurada: 404", async () => {
    enabled = false;
    expect((await POST(req(JSON.stringify({ payload: "x" })))).status).toBe(404);
    expect(verifyAppleEvent).not.toHaveBeenCalled();
  });
});
