import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { signupEnabled, testNumberFor, whatsappEnabled, whatsappOpenFor } from "@/lib/whatsapp/config";
import { sameWaId, waIdsForPhone } from "@/lib/whatsapp/phone";
import { validSignature } from "@/lib/whatsapp/signature";
import { describeIgnored, parseWebhook } from "@/lib/whatsapp/webhook";
import { BOT_GREETING_EVERY_MS, GREETING_MAX, MERCHANT_PAUSE_MS, botDecision, cleanGreeting, greetingText, orderAckText, orderRefFromText, statusText } from "@/lib/whatsapp/bot";

describe("telefone ↔ WhatsApp", () => {
  it("celular com 9: com e sem o nono dígito, sempre com 55", () => {
    expect(waIdsForPhone("(18) 99712-3456")).toEqual(["5518997123456", "551897123456"]);
  });
  it("já com 55 e fixo (sem 9)", () => {
    expect(waIdsForPhone("+55 18 3456-7890")).toEqual(["551834567890"]);
  });
  it("lixo não vira número", () => {
    expect(waIdsForPhone("123")).toEqual([]);
    expect(waIdsForPhone(null)).toEqual([]);
  });
  it("wa_id antigo sem o 9 casa com o telefone com 9", () => {
    expect(sameWaId("551897123456", "5518997123456")).toBe(true);
    expect(sameWaId("5518997123456", "5518997123457")).toBe(false);
  });
});

describe("assinatura da Meta", () => {
  const secret = "segredo-de-teste";
  const body = '{"object":"whatsapp_business_account"}';
  const sig = "sha256=" + createHmac("sha256", secret).update(body).digest("hex");
  it("aceita a assinatura certa", () => expect(validSignature(body, sig, secret)).toBe(true));
  it("recusa corpo mexido, assinatura ausente, formato errado ou sem segredo", () => {
    expect(validSignature(body + " ", sig, secret)).toBe(false);
    expect(validSignature(body, null, secret)).toBe(false);
    expect(validSignature(body, sig.replace("sha256=", "sha1="), secret)).toBe(false);
    expect(validSignature(body, sig, "")).toBe(false);
  });
});

const hook = (field: string, value: unknown) => ({ object: "whatsapp_business_account", entry: [{ id: "WABA1", changes: [{ field, value }] }] });

describe("avisos da Meta", () => {
  it("mensagem do cliente vira inbound com nome e texto", () => {
    const ev = parseWebhook(
      hook("messages", {
        messaging_product: "whatsapp",
        metadata: { display_phone_number: "5518999990000", phone_number_id: "PN1" },
        contacts: [{ wa_id: "5518997123456", profile: { name: "Maria" } }],
        messages: [{ from: "5518997123456", id: "wamid.A", timestamp: "1766340000", type: "text", text: { body: "Oi, tem pastel?" } }],
      }),
    );
    expect(ev).toEqual([{ kind: "inbound", phoneNumberId: "PN1", waId: "5518997123456", name: "Maria", messageId: "wamid.A", text: "Oi, tem pastel?", at: new Date(1766340000 * 1000) }]);
  });
  it("status de entrega e tipos sem texto não quebram (texto vazio)", () => {
    const ev = parseWebhook(
      hook("messages", {
        metadata: { phone_number_id: "PN1" },
        statuses: [{ id: "wamid.X", status: "read" }],
        messages: [{ from: "5518997123456", id: "wamid.B", timestamp: "1766340000", type: "image", image: {} }],
      }),
    );
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ kind: "inbound", text: "", name: "" });
  });
  it("resposta do lojista pelo app vira echo para o cliente", () => {
    const ev = parseWebhook(
      hook("smb_message_echoes", {
        metadata: { phone_number_id: "PN1" },
        message_echoes: [{ from: "5518999990000", to: "5518997123456", id: "wamid.C", timestamp: "1766340100", type: "text", text: { body: "Tem sim" } }],
      }),
    );
    expect(ev).toEqual([{ kind: "echo", phoneNumberId: "PN1", waId: "5518997123456", at: new Date(1766340100 * 1000) }]);
  });
  it("desconexão do número vira disconnected", () => {
    const ev = parseWebhook(hook("account_update", { phone_number: "5518999990000", event: "PARTNER_REMOVED", waba_info: { waba_id: "WABA1" } }));
    expect(ev).toEqual([{ kind: "disconnected", wabaId: "WABA1", reason: "PARTNER_REMOVED" }]);
    const inactive = parseWebhook(
      hook("account_update", { event: "PARTNER_REMOVED", waba_info: { waba_id: "WABA1" }, disconnection_info: { reason: "PRIMARY_INACTIVITY", initiated_by: "SYSTEM" } }),
    );
    expect(inactive).toEqual([{ kind: "disconnected", wabaId: "WABA1", reason: "PRIMARY_INACTIVITY" }]);
  });
  it("corpo estranho vira lista vazia", () => {
    expect(parseWebhook(null)).toEqual([]);
    expect(parseWebhook({ object: "page", entry: [] })).toEqual([]);
    expect(parseWebhook({ object: "whatsapp_business_account", entry: [{ changes: [{ field: "messages", value: { messages: [{ id: 1 }] } }] }] })).toEqual([]);
  });
});

describe("robô", () => {
  const now = new Date("2026-12-21T20:00:00Z");
  const fresh = { lastBotReplyAt: null, pausedUntil: null };
  it("primeira mensagem: saudação", () => expect(botDecision({ contact: fresh, now, autoReply: true, orderRef: null })).toBe("greeting"));
  it("não repete a saudação antes de 12 h", () => {
    const recent = { lastBotReplyAt: new Date(now.getTime() - BOT_GREETING_EVERY_MS + 60_000), pausedUntil: null };
    expect(botDecision({ contact: recent, now, autoReply: true, orderRef: null })).toBeNull();
    const old = { lastBotReplyAt: new Date(now.getTime() - BOT_GREETING_EVERY_MS - 1), pausedUntil: null };
    expect(botDecision({ contact: old, now, autoReply: true, orderRef: null })).toBe("greeting");
  });
  it("lojista conversando: robô quieto, inclusive no pedido", () => {
    const paused = { lastBotReplyAt: null, pausedUntil: new Date(now.getTime() + 1000) };
    expect(botDecision({ contact: paused, now, autoReply: true, orderRef: null })).toBeNull();
    expect(botDecision({ contact: paused, now, autoReply: true, orderRef: 52 })).toBeNull();
    expect(MERCHANT_PAUSE_MS).toBe(2 * 3_600_000);
  });
  it("mensagem do pedido: confirma sempre (mesmo com saudação recente); resposta automática desligada: nada", () => {
    const recent = { lastBotReplyAt: new Date(now.getTime() - 1000), pausedUntil: null };
    expect(botDecision({ contact: recent, now, autoReply: true, orderRef: 52 })).toBe("order-ack");
    expect(botDecision({ contact: fresh, now, autoReply: false, orderRef: null })).toBeNull();
    expect(botDecision({ contact: fresh, now, autoReply: false, orderRef: 52 })).toBe("order-ack");
  });
  it("acha o número do pedido na mensagem montada pelo Vitraa", () => {
    expect(orderRefFromText("*Pedido #0052 — Pastelaria*\n2× Pastel")).toBe(52);
    expect(orderRefFromText("pedido #7 por favor")).toBe(7);
    expect(orderRefFromText("Oi, quero fazer um pedido")).toBeNull();
  });
  it("textos", () => {
    const g = greetingText({ storeName: "Pastelaria MMS", customerName: "Maria Souza", custom: "", openLabel: "Aberta agora", open: true, link: "https://vitraa.com.br/loja/pastelaria-mms", kind: "food" });
    expect(g).toContain("Maria");
    expect(g).not.toContain("Souza");
    expect(g).toContain("https://vitraa.com.br/loja/pastelaria-mms");
    const closed = greetingText({ storeName: "P", customerName: "", custom: "Oi! Bem-vindo à Pastelaria.", openLabel: "Abre amanhã às 18:00", open: false, link: "L", kind: "food" });
    expect(closed).toContain("Oi! Bem-vindo à Pastelaria.");
    expect(closed).toContain("Abre amanhã às 18:00");
    const noHours = greetingText({ storeName: "P", customerName: "", custom: "", openLabel: "", open: null, link: "L", kind: "food" });
    expect(noHours).not.toMatch(/abertos|fechados/);
    expect(noHours).toContain("Veja o cardápio");
    expect(orderAckText({ number: 52, storeName: "P", link: "T", statusUpdates: true })).toBe("Recebemos seu pedido #0052 na P. Avisamos por aqui quando ele andar.\n\nAcompanhe: T");
    expect(statusText({ title: "P aceitou seu pedido", body: "Já está sendo preparado.", number: 52, link: "T" })).toBe(
      "*P aceitou seu pedido* (pedido #0052)\nJá está sendo preparado.\n\nAcompanhe: T",
    );
  });

  it("confirmação do pedido: com os avisos desligados não promete avisar, só entrega o link", () => {
    expect(orderAckText({ number: 52, storeName: "P", link: "T", statusUpdates: false })).toBe("Recebemos seu pedido #0052 na P.\n\nAcompanhe: T");
  });

  const base = { storeName: "P", customerName: "", custom: "", openLabel: "Aberto até 22:00", open: true, link: "L", kind: "food" } as const;
  it("pedidos pausados: avisa a pausa e não convida a pedir", () => {
    const g = greetingText({ ...base, accepting: false, resume: "volta às 14:40" });
    expect(g).toContain("Os pedidos pelo app estão pausados agora (volta às 14:40). Veja o cardápio por aqui:\nL");
    expect(g).not.toMatch(/abertos agora|faça seu pedido/);
    expect(greetingText({ ...base, accepting: false, resume: null })).toContain("pausados agora. Veja o cardápio por aqui:");
    // fechada pelo horário: quando abre diz mais que a pausa, mas o convite para pedir também sai
    const closed = greetingText({ ...base, open: false, openLabel: "Abre amanhã às 18:00", accepting: false, resume: null });
    expect(closed).toContain("Estamos fechados agora. Abre amanhã às 18:00. Veja o cardápio por aqui:");
  });

  it("cardápio só para comida; garagem mostra os veículos", () => {
    expect(greetingText(base)).toContain("Veja o cardápio e faça seu pedido por aqui:");
    for (const kind of ["fashion", "service", "retail"] as const) {
      const g = greetingText({ ...base, kind });
      expect(g).toContain("Veja o catálogo e faça seu pedido por aqui:");
      expect(g).not.toContain("cardápio");
    }
    // garagem sem produtos não tem sacola: nem pedido, nem pausa
    const garage = greetingText({ ...base, kind: "retail", garage: true, accepting: false, resume: null });
    expect(garage).toContain("Estamos abertos agora. Veja os veículos por aqui:");
    expect(garage).not.toMatch(/pedido|catálogo/);
  });
});

describe("saudação do lojista", () => {
  it("tira caracteres de controle, junta quebras demais e corta no limite", () => {
    expect(cleanGreeting("  Oi\u0007 tudo bem?\r\n\r\n\r\n\r\nBem-vindo ")).toBe("Oi tudo bem?\n\nBem-vindo");
    expect(cleanGreeting("x".repeat(GREETING_MAX + 50))).toHaveLength(GREETING_MAX);
    expect(cleanGreeting(null)).toBe("");
  });
});

describe("lojas liberadas (fase de teste)", () => {
  const on = () => {
    vi.stubEnv("WHATSAPP_APP_ID", "A");
    vi.stubEnv("WHATSAPP_APP_SECRET", "S");
    vi.stubEnv("WHATSAPP_CONFIG_ID", "C");
    vi.stubEnv("WHATSAPP_VERIFY_TOKEN", "V");
  };
  afterEach(() => vi.unstubAllEnvs());

  it("sem lista: todas as lojas; com lista: só as citadas (sem diferenciar maiúsculas e espaços)", () => {
    on();
    vi.stubEnv("WHATSAPP_STORES", "");
    expect(whatsappOpenFor("qualquer")).toBe(true);
    vi.stubEnv("WHATSAPP_STORES", " loja-teste , Pastelaria ");
    expect(whatsappOpenFor("loja-teste")).toBe(true);
    expect(whatsappOpenFor("pastelaria")).toBe(true);
    expect(whatsappOpenFor("burguer-do-ze")).toBe(false);
  });

  it("sem as chaves da Meta: fechado para todas", () => {
    vi.stubEnv("WHATSAPP_APP_ID", "");
    vi.stubEnv("WHATSAPP_STORES", "loja-teste");
    expect(whatsappOpenFor("loja-teste")).toBe(false);
  });
});

describe("número de teste da Meta (sem CNPJ)", () => {
  const testOn = () => {
    for (const k of ["WHATSAPP_APP_ID", "WHATSAPP_CONFIG_ID"]) vi.stubEnv(k, "");
    vi.stubEnv("WHATSAPP_APP_SECRET", "S");
    vi.stubEnv("WHATSAPP_VERIFY_TOKEN", "V");
    vi.stubEnv("WHATSAPP_TEST_TOKEN", "TOK");
    vi.stubEnv("WHATSAPP_TEST_WABA_ID", "111222333");
    vi.stubEnv("WHATSAPP_TEST_PHONE_ID", "444555666");
    vi.stubEnv("WHATSAPP_STORES", "loja-teste");
  };
  afterEach(() => vi.unstubAllEnvs());

  it("liga só para a loja da lista, sem precisar do Cadastro Incorporado", () => {
    testOn();
    expect(whatsappEnabled()).toBe(true);
    expect(signupEnabled()).toBe(false);
    expect(whatsappOpenFor("loja-teste")).toBe(true);
    expect(testNumberFor("Loja-Teste")).toEqual({ token: "TOK", wabaId: "111222333", phoneNumberId: "444555666" });
    expect(testNumberFor("outra")).toBeNull();
  });

  it("lista vazia: o número de teste não abre para loja nenhuma", () => {
    testOn();
    vi.stubEnv("WHATSAPP_STORES", "");
    expect(testNumberFor("loja-teste")).toBeNull();
    expect(whatsappOpenFor("loja-teste")).toBe(false);
  });

  it("falta uma das três variáveis ou o segredo do app: desligado", () => {
    testOn();
    vi.stubEnv("WHATSAPP_TEST_PHONE_ID", "");
    expect(whatsappEnabled()).toBe(false);
    testOn();
    vi.stubEnv("WHATSAPP_APP_SECRET", "");
    expect(testNumberFor("loja-teste")).toBeNull();
  });
});

describe("mensagem de quem tem nome de usuário", () => {
  const body = {
    object: "whatsapp_business_account",
    entry: [{ id: "W", changes: [{ field: "messages", value: { metadata: { phone_number_id: "PN" }, contacts: [{ profile: { name: "Ana", username: "ana" }, user_id: "BR.5518997123456" }], messages: [{ from_user_id: "BR.5518997123456", id: "wamid.9", timestamp: "1798000000", type: "text", text: { body: "Oi" } }] } }] }],
  };
  it("usa o identificador no lugar do telefone, com o nome", () => {
    expect(parseWebhook(body)).toMatchObject([{ kind: "inbound", waId: "BR.5518997123456", name: "Ana", text: "Oi" }]);
  });
  it("o identificador nunca passa por telefone (não confirma pedido de outra pessoa)", () => {
    expect(waIdsForPhone("BR.5518997123456")).toEqual([]);
    expect(sameWaId("BR.5518997123456", "(18) 99712-3456")).toBe(false);
  });
  it("aviso sem uso: descreve só o tipo, sem dados do cliente", () => {
    const d = describeIgnored({ object: "whatsapp_business_account", entry: [{ id: "W", changes: [{ field: "messages", value: { metadata: { phone_number_id: "PN" }, statuses: [{ status: "failed", recipient_id: "5518997123456", errors: [{ code: 131030, title: "x" }] }] } }] }] });
    expect(d).toEqual({ fields: ["messages"], statuses: ["failed:131030"], messages: 0 });
    expect(JSON.stringify(d)).not.toContain("5518997123456");
  });
});

describe("avisos de entrega", () => {
  const status = (st: object) => ({ object: "whatsapp_business_account", entry: [{ id: "W", changes: [{ field: "messages", value: { metadata: { phone_number_id: "PN" }, statuses: [st] } }] }] });
  it("não entregue vira evento com o código; entregue também; lido e enviado não", () => {
    expect(parseWebhook(status({ status: "failed", recipient_id: "551897123456", errors: [{ code: 131031 }] }))).toEqual([{ kind: "failed", phoneNumberId: "PN", waId: "551897123456", code: 131031 }]);
    expect(parseWebhook(status({ status: "delivered", recipient_id: "551897123456" }))).toEqual([{ kind: "delivered", phoneNumberId: "PN" }]);
    expect(parseWebhook(status({ status: "sent", recipient_id: "551897123456" }))).toEqual([]);
  });
});
