import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { WhatsAppAuthError, accountReport } from "@/lib/whatsapp/api";
import { explainReport } from "@/lib/whatsapp/diagnose";

let urls: URL[] = [];
let answer: (u: URL) => { status: number; body: unknown };
beforeEach(() => {
  urls = [];
  vi.stubEnv("WHATSAPP_GRAPH_VERSION", "v27.0");
  vi.stubGlobal("fetch", async (url: string) => {
    const u = new URL(url);
    urls.push(u);
    const r = answer(u);
    return new Response(JSON.stringify(r.body), { status: r.status });
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const health = (list: unknown[]) => ({ health_status: { can_send_message: "BLOCKED", entities: list } });
const reply = (h: unknown, phone: unknown = {}, waba: unknown = {}) => (u: URL) => {
  const f = u.searchParams.get("fields") ?? "";
  return { status: 200, body: f === "health_status" ? h : u.pathname.endsWith("/PN1") ? phone : waba };
};

describe("diagnóstico da conta do WhatsApp", () => {
  it("junta o que a Meta diz do número, da conta e da empresa", async () => {
    answer = reply(
      health([
        { entity_type: "PHONE_NUMBER", id: "PN1", can_send_message: "AVAILABLE" },
        { entity_type: "BUSINESS", id: "B1", can_send_message: "BLOCKED", errors: [{ error_code: 141010, error_description: "Business restricted", possible_solution: "Appeal" }] },
      ]),
      { status: "CONNECTED", account_mode: "SANDBOX" },
      { account_review_status: "APPROVED", business_verification_status: "not_verified" },
    );
    const r = await accountReport("T", "W1", "PN1");
    expect(r.entities).toEqual([
      { entity: "PHONE_NUMBER", status: "AVAILABLE", notes: [], errors: [] },
      { entity: "BUSINESS", status: "BLOCKED", notes: [], errors: [{ code: 141010, why: "Business restricted", fix: "Appeal" }] },
    ]);
    expect(r).toMatchObject({ mode: "SANDBOX", phoneStatus: "CONNECTED", review: "APPROVED", verification: "not_verified" });
    expect(urls.every((u) => !u.toString().includes("T="))).toBe(true);
  });

  it("um campo recusado não derruba o resto", async () => {
    answer = (u) => (u.searchParams.get("fields") === "health_status" ? { status: 200, body: health([]) } : { status: 400, body: { error: { message: "nonexisting field", code: 100 } } });
    const r = await accountReport("T", "W1", "PN1");
    expect(r.entities).toEqual([]);
    expect(r.review).toBe("");
  });

  it("chave recusada é erro de chave, não de bloqueio", async () => {
    answer = () => ({ status: 401, body: { error: { message: "expired", code: 190 } } });
    await expect(accountReport("T", "W1", "PN1")).rejects.toBeInstanceOf(WhatsAppAuthError);
  });
});

const base = { entities: [], mode: "SANDBOX", phoneStatus: "CONNECTED", review: "APPROVED", verification: "not_verified" };
const ent = (entity: string, status: string, errors: { code?: number; why?: string; fix?: string }[] = []) => ({ entity, status, notes: [] as string[], errors });

describe("explicação em português", () => {
  it("empresa bloqueada: trocar de número não resolve, só a análise", () => {
    const x = explainReport({ ...base, entities: [ent("PHONE_NUMBER", "AVAILABLE"), ent("BUSINESS", "BLOCKED", [{ code: 1, why: "Restricted", fix: "Appeal" }])] }, true);
    expect(x.blocked).toBe(true);
    expect(x.title).toBe("A trava está no portfólio da empresa");
    expect(x.next).toContain("análise");
    expect(x.lines.find((l) => l.label === "Portfólio da empresa")).toMatchObject({ state: "Bloqueado", tone: "bad", detail: "Restricted Appeal (código 1)" });
  });

  it("só a conta de teste ou o número: outro número resolve", () => {
    for (const e of ["WABA", "PHONE_NUMBER"]) {
      const x = explainReport({ ...base, entities: [ent(e, "BLOCKED"), ent("BUSINESS", "LIMITED")] }, false);
      expect(x.title).toBe("A trava está só no número de teste");
      expect(x.next).toContain("chip");
    }
  });

  it("app bloqueado aponta para o app", () => {
    expect(explainReport({ ...base, entities: [ent("APP", "BLOCKED")] }, false).title).toBe("A trava está no app da Meta");
  });

  it("tudo liberado, mas o último envio foi barrado: não diz que está resolvido", () => {
    const livre = { ...base, entities: [ent("WABA", "AVAILABLE"), ent("BUSINESS", "AVAILABLE")] };
    expect(explainReport(livre, true)).toMatchObject({ blocked: false, title: "A Meta diz que está liberado" });
    expect(explainReport(livre, true).next).toContain("Oi");
  });

  it("sem resposta da Meta sobre a conta não inventa motivo", () => {
    expect(explainReport(base, true).title).toBe("A Meta não informou o motivo");
  });

  it("dados do portfólio faltando: diz quais e leva à página certa", () => {
    const x = explainReport(
      {
        ...base,
        entities: [
          ent("PHONE_NUMBER", "AVAILABLE", [{ code: 138024, why: "WhatsApp Business calling cannot use SIP", fix: "Configure SIP" }]),
          ent("WABA", "BLOCKED", [{ code: 141006, why: "There is an error with the payment method.", fix: "Add" }]),
          ent("BUSINESS", "BLOCKED", [
            { code: 141010, why: "The Business has not passed business verification.", fix: "Visit" },
            { code: 131000, why: "Your business profile is incomplete. The following fields are required: Legal Name, Country, and Website.", fix: "Complete" },
          ]),
          ent("APP", "AVAILABLE", [{ code: 138025, why: "This app cannot use SIP", fix: "Configure" }]),
        ],
      },
      true,
    );
    expect(x.title).toBe("Faltam dados no portfólio da empresa");
    expect(x.next).toContain("nome jurídico, país e site");
    expect(x.link?.href).toBe("https://business.facebook.com/latest/settings/business_info");
    const detail = (l: string) => x.lines.find((i) => i.label === l)?.detail;
    // ligação por voz não é usada pelo robô: não aparece
    expect(detail("Número")).toBe("");
    expect(detail("App da Meta")).toBe("");
    expect(detail("Conta do WhatsApp")).toBe("Sem forma de pagamento válida na Meta. (código 141006)");
    expect(detail("Portfólio da empresa")).toBe("Empresa ainda não verificada pela Meta. (código 141010) Faltam dados: nome jurídico, país e site. (código 131000)");
  });

  it("só falta cartão: o robô responde quem chama, então manda testar antes de trocar de número", () => {
    const cartao = { code: 141006, why: "There is an error with the payment method. This will block business initiated conversations.", fix: "Add" };
    const x = explainReport({ ...base, entities: [ent("PHONE_NUMBER", "AVAILABLE"), ent("WABA", "BLOCKED", [cartao]), ent("BUSINESS", "LIMITED", [{ code: 141010 }])] }, true);
    expect(x.title).toBe("Pode testar: falta só o cartão");
    expect(x.next).toContain("Oi");
    expect(x.next).not.toContain("chip");
    // outro motivo junto do cartão continua sendo trava da conta
    const y = explainReport({ ...base, entities: [ent("WABA", "BLOCKED", [cartao, { code: 1, why: "Restricted" }])] }, true);
    expect(y.title).toBe("A trava está só no número de teste");
  });

  it("131000 com outro texto continua como a Meta escreveu", () => {
    const x = explainReport({ ...base, entities: [ent("BUSINESS", "BLOCKED", [{ code: 131000, why: "Something went wrong", fix: "Retry" }])] }, true);
    expect(x.title).toBe("A trava está no portfólio da empresa");
    expect(x.lines[0].detail).toBe("Something went wrong Retry (código 131000)");
  });
});
