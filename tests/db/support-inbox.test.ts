import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import type { IncomingEmail, SupportDecision } from "@/lib/support-inbox/agent";
import { buildDigest } from "@/lib/support-inbox/digest";
import { handleSupportEmail, MAX_AUTO_REPLIES_PER_DAY, MAX_EMAILS_PER_SENDER_PER_DAY, SIGNATURE } from "@/lib/support-inbox/handle";
import { SUPPORT_SYSTEM } from "@/lib/support-inbox/agent";
import type { InboxApi, ThreadEmail } from "@/lib/support-inbox/resend";

const P = "teste-atend-";
const OWNER = "dono@exemplo.com";
const clean = () => db.supportEmail.deleteMany({ where: { emailId: { startsWith: P } } });

type Calls = { reply: string[]; forward: { to: string; text: string }[]; moved: string[]; read: string[] };
function fakeApi(mail: Partial<ThreadEmail>, opts: { replyFails?: boolean; readFails?: boolean; forwardFails?: boolean } = {}): { api: InboxApi; calls: Calls } {
  const calls: Calls = { reply: [], forward: [], moved: [], read: [] };
  const api: InboxApi = {
    getEmail: async (_t, id) => {
      if (opts.readFails) throw new Error('Resend GET: 401 {"message":"This API key is restricted to only send emails"}');
      return {
      id,
      direction: "inbound",
      from: '"Ana Lima" <ana@exemplo.com>',
      to: ["atendimento@vitraa.com.br"],
      subject: "Meu pedido",
      text: "Oi, meu pedido não chegou.",
      ...mail,
      };
    },
    reply: async (_t, _e, b) => {
      if (opts.replyFails) throw new Error("falhou");
      calls.reply.push(b.text);
    },
    forward: async (_t, _e, b) => {
      if (opts.forwardFails) throw new Error("403");
      calls.forward.push({ to: b.to, text: b.text });
    },
    moveTo: async (t, f) => void calls.moved.push(`${t}:${f}`),
    markRead: async (t) => void calls.read.push(t),
  };
  return { api, calls };
}
const decision = (d: Partial<SupportDecision> = {}): SupportDecision => ({
  category: "pedido",
  escalate: false,
  reply: "Olá, Ana! Vamos verificar com a loja.",
  summary: "Pedido não chegou",
  note_for_owner: "",
  ...d,
});
let n = 0;
const ev = () => ({ threadId: `${P}t${++n}`, emailId: `${P}e${n}`, from: "ana@exemplo.com" });

beforeEach(clean);
afterAll(async () => {
  await clean();
  await db.$disconnect();
});

describe("transparência: resposta com apoio de IA", () => {
  it("a assinatura avisa o apoio de assistente automático e o agente não nega ser IA", () => {
    expect(SIGNATURE).toMatch(/assistente automático/);
    expect(SUPPORT_SYSTEM).not.toMatch(/Nunca diga que é uma IA/);
    expect(SUPPORT_SYSTEM).toMatch(/se perguntarem, diga que/i);
  });
});

describe("atendimento por e-mail", () => {
  it("responde na hora, com assinatura, e não incomoda o responsável", async () => {
    const { api, calls } = fakeApi({});
    let seen: IncomingEmail | null = null;
    const r = await handleSupportEmail(ev(), { api, owner: OWNER, agent: async (e) => ((seen = e), decision()) });
    expect(r).toEqual({ status: "DONE", replied: true, escalated: false });
    expect(calls.reply[0]).toContain("Olá, Ana!");
    expect(calls.reply[0].endsWith(SIGNATURE)).toBe(true);
    expect(calls.forward).toHaveLength(0);
    expect(calls.read).toHaveLength(1);
    expect(seen!.fromName).toBe("Ana Lima");
    const row = await db.supportEmail.findFirstOrThrow({ where: { emailId: `${P}e${n}` } });
    expect(row).toMatchObject({ status: "DONE", replied: true, escalated: false, category: "pedido", fromEmail: "ana@exemplo.com" });
  });

  it("caso sensível: responde e encaminha com o resumo", async () => {
    const { api, calls } = fakeApi({});
    const r = await handleSupportEmail(ev(), {
      api,
      owner: OWNER,
      agent: async () => decision({ category: "urgente", escalate: true, note_for_owner: "Pede reembolso de R$ 80." }),
    });
    expect(r).toMatchObject({ replied: true, escalated: true });
    expect(calls.forward[0].to).toBe(OWNER);
    expect(calls.forward[0].text).toContain("Pede reembolso de R$ 80.");
    expect(calls.forward[0].text).toContain("Resposta automática enviada: sim");
    expect(calls.read).toHaveLength(0); // fica como não lido para o responsável
  });

  it("spam vai para a pasta de spam, sem resposta", async () => {
    const { api, calls } = fakeApi({});
    const e = ev();
    const r = await handleSupportEmail(e, { api, owner: OWNER, agent: async () => decision({ category: "spam", reply: "" }) });
    expect(r).toMatchObject({ replied: false, escalated: false });
    expect(calls.moved).toEqual([`${e.threadId}:spam`]);
    expect(calls.reply).toHaveLength(0);
  });

  it("entrega repetida do webhook não responde duas vezes", async () => {
    const { api, calls } = fakeApi({});
    const e = ev();
    const deps = { api, owner: OWNER, agent: async () => decision() };
    await handleSupportEmail(e, deps);
    expect((await handleSupportEmail(e, deps)).status).toBe("DUPLICATE");
    expect(calls.reply).toHaveLength(1);
  });

  it("não conversa com robôs, com o próprio Vitraa nem com o responsável", async () => {
    for (const from of ["no-reply@banco.com", "pedidos@vitraa.com.br", OWNER]) {
      const { api, calls } = fakeApi({ from });
      let called = false;
      const r = await handleSupportEmail(ev(), { api, owner: OWNER, agent: async () => ((called = true), decision()) });
      expect(r.status, from).toBe("SKIPPED");
      expect(called).toBe(false);
      expect(calls.reply).toHaveLength(0);
    }
    const { api } = fakeApi({ direction: "outbound" });
    expect((await handleSupportEmail(ev(), { api, owner: OWNER, agent: async () => decision() })).status).toBe("SKIPPED");
  });

  it(`depois de ${MAX_AUTO_REPLIES_PER_DAY} respostas no dia, passa para uma pessoa`, async () => {
    const results = [];
    let forwards = 0;
    for (let i = 0; i <= MAX_AUTO_REPLIES_PER_DAY; i++) {
      const { api, calls } = fakeApi({});
      results.push(await handleSupportEmail(ev(), { api, owner: OWNER, agent: async () => decision() }));
      forwards += calls.forward.length;
    }
    expect(results.slice(0, -1).every((r) => r.replied)).toBe(true);
    expect(results.at(-1)).toMatchObject({ replied: false, escalated: true });
    expect(forwards).toBe(1);
  });

  it(`mais de ${MAX_EMAILS_PER_SENDER_PER_DAY} e-mails do mesmo remetente no dia: nem agente nem encaminhamento`, async () => {
    let agentCalls = 0;
    let forwards = 0;
    let last;
    for (let i = 0; i <= MAX_EMAILS_PER_SENDER_PER_DAY; i++) {
      const { api, calls } = fakeApi({});
      last = await handleSupportEmail(ev(), { api, owner: OWNER, agent: async () => (agentCalls++, decision()) });
      forwards += calls.forward.length;
    }
    expect(agentCalls).toBe(MAX_EMAILS_PER_SENDER_PER_DAY);
    expect(last).toMatchObject({ status: "DONE", replied: false, escalated: false });
    expect(forwards).toBe(MAX_EMAILS_PER_SENDER_PER_DAY - MAX_AUTO_REPLIES_PER_DAY);
    // não some: aparece no resumo como sem resposta
    const d = await buildDigest("semana", { now: new Date(Date.now() + 60_000) });
    expect(d.text).toContain("Sem resposta");
    expect(d.text).toContain("ana@exemplo.com: Meu pedido");
  });

  it("limite do dia do atendimento automático: não chama o agente e encaminha para uma pessoa", async () => {
    let agentCalls = 0;
    const results = [];
    const forwarded: string[] = [];
    for (let i = 0; i < 3; i++) {
      const { api, calls } = fakeApi({ from: `"P${i}" <pessoa${i}@exemplo.com>` });
      results.push(await handleSupportEmail(ev(), { api, owner: OWNER, limits: { agentPerDay: 2 }, agent: async () => (agentCalls++, decision()) }));
      forwarded.push(...calls.forward.map((f) => f.text));
    }
    expect(agentCalls).toBe(2);
    expect(results[2]).toMatchObject({ replied: false, escalated: true });
    expect(forwarded.at(-1)).toContain("Limite diário");
  });

  it("encaminhamentos ao responsável têm teto diário; o resto fica para o resumo", async () => {
    const results = [];
    for (let i = 0; i < 3; i++) {
      const { api } = fakeApi({ from: `"P${i}" <outra${i}@exemplo.com>` });
      results.push(await handleSupportEmail(ev(), { api, owner: OWNER, limits: { forwardsPerDay: 2 }, agent: async () => decision({ escalate: true }) }));
    }
    expect(results.map((r) => r.escalated)).toEqual([true, true, false]);
    const row = await db.supportEmail.findUnique({ where: { emailId: `${P}e${n}` } });
    expect(row?.note).toContain("resumo");
  });

  /** linhas de um bloco do resumo ("Sem resposta…", "Encaminhados para você…") */
  const block = (text: string, title: string) => {
    const lines = text.split("\n");
    const at = lines.findIndex((l) => l.startsWith(title));
    return at < 0 ? [] : lines.slice(at + 1, lines.indexOf("", at + 1));
  };
  const digestNow = () => buildDigest("semana", { now: new Date(Date.now() + 60_000) });

  it("caso para o responsável que passou do teto: respondido, mas não lido, e com nome no resumo", async () => {
    const read: string[] = [];
    for (let i = 0; i < 3; i++) {
      const { api, calls } = fakeApi({ from: `"P${i}" <teto${i}@exemplo.com>` });
      await handleSupportEmail(ev(), { api, owner: OWNER, limits: { forwardsPerDay: 2 }, agent: async () => decision({ category: "urgente", escalate: true, summary: `Cobrança em dobro ${i}`, note_for_owner: "Pede o dinheiro de volta." }) });
      read.push(...calls.read);
    }
    // a pessoa leu que "o responsável vai retornar": a conversa não pode ficar como lida
    expect(read).toEqual([]);
    const row = await db.supportEmail.findUniqueOrThrow({ where: { emailId: `${P}e${n}` } });
    expect(row).toMatchObject({ replied: true, escalated: false });
    // a recomendação do agente não saiu por e-mail: fica guardada aqui
    expect(row.note).toContain("Pede o dinheiro de volta.");
    const d = await digestNow();
    expect(block(d.text, "Precisam de você e não foram encaminhados")).toEqual([expect.stringContaining("teto2@exemplo.com: Cobrança em dobro 2")]);
    expect(block(d.text, "Encaminhados para você")).toHaveLength(2);
    expect(block(d.text, "Sem resposta")).toEqual([]);
  });

  it("encaminhamento e aviso falharam: a conversa segue não lida e o caso aparece no resumo", async () => {
    const { api, calls } = fakeApi({}, { forwardFails: true });
    const r = await handleSupportEmail(ev(), {
      api,
      owner: OWNER,
      alert: async () => false,
      agent: async () => decision({ category: "urgente", escalate: true, summary: "Quer apagar os dados (LGPD)" }),
    });
    expect(r).toMatchObject({ replied: true, escalated: false });
    expect(calls.read).toEqual([]);
    const d = await digestNow();
    expect(block(d.text, "Precisam de você e não foram encaminhados")).toEqual([expect.stringContaining("ana@exemplo.com: Quer apagar os dados (LGPD)")]);
  });

  it("quem ficou sem resposta e sem encaminhamento aparece uma vez só no resumo", async () => {
    const { api } = fakeApi({}, { replyFails: true, forwardFails: true });
    await handleSupportEmail(ev(), { api, owner: OWNER, alert: async () => false, agent: async () => decision() });
    const d = await digestNow();
    expect(block(d.text, "Sem resposta")).toHaveLength(1);
    expect(block(d.text, "Precisam de você e não foram encaminhados")).toEqual([]);
  });

  it("muitos e-mails juntos não furam o teto do agente nem o de encaminhamentos", async () => {
    let agentCalls = 0;
    let forwards = 0;
    // o agente demora: todos chegam antes de algum terminar
    let release!: () => void;
    const slow = new Promise<void>((r) => (release = r));
    const runs = Array.from({ length: 5 }, (_, i) => {
      const { api, calls } = fakeApi({ from: `"R${i}" <rajada${i}@exemplo.com>` });
      return handleSupportEmail(ev(), {
        api,
        owner: OWNER,
        limits: { agentPerDay: 2, forwardsPerDay: 1 },
        agent: async () => (agentCalls++, await slow, decision({ escalate: true })),
      }).then((r) => ((forwards += calls.forward.length), r));
    });
    await new Promise((r) => setTimeout(r, 300));
    release();
    await Promise.all(runs);
    expect(agentCalls).toBeLessThanOrEqual(2);
    expect(forwards).toBeLessThanOrEqual(1);
  });

  it("e-mail parado no meio (função encerrada) avisa o responsável e aparece no resumo", async () => {
    const stuck = ev();
    await db.supportEmail.create({
      data: { emailId: stuck.emailId, threadId: stuck.threadId, fromEmail: "parado@exemplo.com", subject: "Cadê meu pedido", createdAt: new Date(Date.now() - 30 * 60_000) },
    });
    // o resumo já mostra como sem resposta
    const d = await buildDigest("semana", { now: new Date(Date.now() + 60_000) });
    expect(d.text).toContain("parado@exemplo.com: Cadê meu pedido");

    const alerts: string[] = [];
    const { api } = fakeApi({});
    await handleSupportEmail(ev(), { api, owner: OWNER, agent: async () => decision(), alert: async (m) => (alerts.push(m.text), true) });
    expect(alerts.join("\n")).toContain("parado@exemplo.com");
    const row = await db.supportEmail.findUniqueOrThrow({ where: { emailId: stuck.emailId } });
    expect(row.status).toBe("ERROR");
    // o próximo e-mail não avisa de novo
    await handleSupportEmail(ev(), { api, owner: OWNER, agent: async () => decision(), alert: async (m) => (alerts.push(m.text), true) });
    expect(alerts).toHaveLength(1);
  });

  it("agente fora do ar ou resposta que não sai: vai para o responsável", async () => {
    const a = fakeApi({});
    const r1 = await handleSupportEmail(ev(), {
      api: a.api,
      owner: OWNER,
      agent: async () => {
        throw new Error("sem chave");
      },
    });
    expect(r1).toEqual({ status: "ERROR", replied: false, escalated: true });
    expect(a.calls.forward[0].text).toContain("Responda manualmente");

    const b = fakeApi({}, { replyFails: true });
    const r2 = await handleSupportEmail(ev(), { api: b.api, owner: OWNER, agent: async () => decision() });
    expect(r2).toMatchObject({ replied: false, escalated: true });
    expect(b.calls.forward[0].text).toContain("Resposta automática enviada: não");
  });
});

describe("aviso quando a caixa falha", () => {
  it("não deu para ler: avisa o responsável uma vez por hora, com remetente e a dica da chave", async () => {
    const alerts: { subject: string; text: string }[] = [];
    const alert = async (m: { subject: string; text: string }) => (alerts.push(m), true);
    const { api } = fakeApi({}, { readFails: true });
    const now = new Date();
    const r1 = await handleSupportEmail({ ...ev(), subject: "Meu pedido" }, { api, owner: OWNER, alert, now, agent: async () => decision() });
    expect(r1).toEqual({ status: "ERROR", replied: false, escalated: true });
    expect(alerts).toHaveLength(1);
    expect(alerts[0].text).toContain("ana@exemplo.com");
    expect(alerts[0].text).toContain("Meu pedido");
    expect(alerts[0].text).toContain("acesso completo");
    const row = await db.supportEmail.findFirstOrThrow({ where: { emailId: `${P}e${n}` } });
    expect(row).toMatchObject({ status: "ERROR", escalated: true, subject: "Meu pedido" });

    // a chave quebrada derruba todos: na mesma hora, sem aviso repetido
    const r2 = await handleSupportEmail(ev(), { api, owner: OWNER, alert, now, agent: async () => decision() });
    expect(r2.escalated).toBe(false);
    expect(alerts).toHaveLength(1);

    // passada a hora, avisa de novo
    const later = new Date(now.getTime() + 61 * 60_000);
    await handleSupportEmail(ev(), { api, owner: OWNER, alert, now: later, agent: async () => decision() });
    expect(alerts).toHaveLength(2);
  });

  it("encaminhar falhou: o resumo vai como e-mail comum", async () => {
    const alerts: { subject: string; text: string }[] = [];
    const { api, calls } = fakeApi({}, { forwardFails: true });
    const r = await handleSupportEmail(ev(), {
      api,
      owner: OWNER,
      alert: async (m) => (alerts.push(m), true),
      agent: async () => decision({ category: "urgente", escalate: true, note_for_owner: "Pede reembolso." }),
    });
    expect(r).toMatchObject({ replied: true, escalated: true });
    expect(calls.forward).toHaveLength(0);
    expect(alerts[0].text).toContain("Pede reembolso.");
    expect(alerts[0].text).toContain("O encaminhamento pela caixa falhou");
  });
});

describe("resumo do atendimento", () => {
  it("conta o mês anterior, por assunto, sem os automáticos", async () => {
    const at = (d: string) => new Date(`2031-03-${d}T15:00:00Z`);
    const rows = [
      { category: "pedido", replied: true, escalated: false, status: "DONE", createdAt: at("02"), fromEmail: "a@x.com" },
      { category: "pedido", replied: true, escalated: true, status: "DONE", createdAt: at("10"), fromEmail: "b@x.com" },
      { category: "lojista", replied: true, escalated: false, status: "DONE", createdAt: at("20"), fromEmail: "a@x.com" },
      { category: "spam", replied: false, escalated: false, status: "DONE", createdAt: at("21"), fromEmail: "s@x.com" },
      { category: "spam", replied: false, escalated: false, status: "SKIPPED", createdAt: at("22"), fromEmail: "no-reply@x.com" },
      { category: "pedido", replied: true, escalated: false, status: "DONE", createdAt: new Date("2031-04-01T04:00:00Z"), fromEmail: "c@x.com" },
    ];
    await db.supportEmail.createMany({
      data: rows.map((r, i) => ({ ...r, emailId: `${P}d${i}`, threadId: `${P}dt${i}`, subject: "x", summary: `resumo ${i}` })),
    });
    let sent: string[] = [];
    const d = await buildDigest("mes", {
      now: new Date("2031-04-01T11:23:00Z"),
      themes: async (s) => ((sent = s), "- Atrasos na entrega"),
    });
    expect(d.total).toBe(4);
    expect(d.text).toContain("março");
    expect(d.text).toContain("de 2 pessoas");
    expect(d.text).toContain("3 respondidos");
    expect(d.text).toContain("1 encaminhado para você");
    expect(d.text).toContain("Atrasos na entrega");
    expect(d.text).toContain("b@x.com: resumo 1");
    expect(sent).toHaveLength(3); // spam fica fora dos temas
  });
});
