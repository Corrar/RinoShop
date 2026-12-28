import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { bannedIn } from "@/lib/courier/rules";
import { DUTY_TITLE, STORE_DUTY_TEXT } from "@/lib/legal";
import type { DayStage } from "@/lib/courier/deal-view";

vi.mock("@/app/painel/motoboys/actions", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
const { DayCard, dayStatus } = await import("@/components/painel/courier/day-card");
const { DoorStrip } = await import("@/components/painel/courier/door-strip");
const { BEFORE_HIRING, BeforeHiring } = await import("@/components/painel/courier/before-hiring");
const { Glance, recordText } = await import("@/components/painel/courier/ui");
type Card = Parameters<typeof dayStatus>[0];

const filesOf = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? filesOf(join(dir, f)) : /\.tsx?$/.test(f) ? [join(dir, f)] : []));
/** só o que pode aparecer na tela: sem comentário e sem import */
const visible = (code: string) => code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "").replace(/^import .*$/gm, "");

const files = [...filesOf("src/app/painel/motoboys"), ...filesOf("src/components/painel/courier")];

describe("textos das telas da loja na rede de motoboys", () => {
  it.each(files)("%s não usa palavra proibida", (f) => {
    expect(bannedIn(visible(readFileSync(f, "utf8")))).toEqual([]);
  });

  it("nenhuma tela pede ou mostra nascimento, nem escreve dado fechado no console", () => {
    for (const f of files) {
      const code = visible(readFileSync(f, "utf8"));
      expect(code, f).not.toMatch(/console\./);
      expect(code, f).not.toMatch(/birth|nascimento/i);
    }
  });

  it("antes de contratar: quem contrata é a loja, na primeira linha", () => {
    expect(BEFORE_HIRING[0]).toBe("Quem contrata é você. O Vitraa só aproxima.");
    expect(BEFORE_HIRING).toHaveLength(5);
  });

  it("a loja que confere de novo não lê que foi o motoboy quem mudou: pode ter sido o texto do contrato", () => {
    const code = visible(readFileSync("src/app/painel/motoboys/combinado/[id]/page.tsx", "utf8"));
    expect(code).toContain("O cadastro, o combinado ou o texto do contrato mudou depois que você assinou.");
    expect(code).not.toMatch(/mudou algo/);
  });

  it("quem responde pelo quê aparece inteiro, aberto na entrada e guardado depois", () => {
    for (const closed of [false, true]) {
      const h = renderToStaticMarkup(createElement(BeforeHiring, { closed }));
      for (const t of [DUTY_TITLE, ...STORE_DUTY_TEXT]) expect(h).toContain(t);
    }
  });
});

const base = {
  id: "d", start: "2027-01-12T21:00:00.000Z", end: "2027-01-13T02:00:00.000Z", now: "2027-01-12T20:30:00.000Z", when: "hoje, das 18h às 23h", open: true, goingAt: null, arrivedAt: null, doorOkAt: null, endedAt: null, openOrders: 0, courierGone: false,
  bike: null, settle: null, pay: null, unpaid: null, noShow: null, cancelled: null, replaceAsked: false, refill: null, soon: false, dates: { due: null, noShowUntil: null },
  can: {}, dealId: "x", profileId: "p", name: "João", photo: null, phone: null,
} as unknown as Card;
const status = (stage: DayStage, over: Partial<Card> = {}) => dayStatus({ ...base, stage, ...over } as Card);

describe("situação do dia, para a loja", () => {
  it("antes: vai, ainda não confirmou, e a uma hora pergunta se quer falar com ele", () => {
    expect(status("BOOKED", { goingAt: base.now }).text).toBe("Vai");
    expect(status("BOOKED")).toMatchObject({ text: "Ainda não confirmou", hint: null });
    expect(status("BOOKED", { soon: true }).hint).toBe("João ainda não confirmou. Quer falar com ele?");
  });
  it("acerto: de quem é a vez", () => {
    const settle = { version: 1, by: null, appCount: 9, deliveries: null, far: null, extraCents: null, extraNote: "", totalCents: null, inssCents: null, netCents: null, sentAt: null, agreed: false, silent: false, grew: false };
    const s = (o: object) => status("SETTLE", { settle: { ...settle, ...o } as Card["settle"] }).text;
    expect(s({})).toBe("Falta o acerto");
    expect(s({ by: "COURIER" })).toBe("Confira o acerto");
    expect(s({ by: "STORE" })).toBe("Acerto enviado");
    expect(s({ by: "STORE", silent: true })).toBe("Sem resposta");
    expect([s({ by: "COURIER", grew: true }), s({ by: "STORE", grew: true, silent: true })]).toEqual(["Corrija o acerto", "Corrija o acerto"]);
  });
  it("motoboy que excluiu a conta: a loja não espera por ele", () => {
    const pay = { cents: 7200, late: false, dueAt: base.now, paidAt: null, receivedAt: null };
    const settle = { version: 1, by: "STORE", appCount: 9 } as Card["settle"];
    const gone = "O motoboy excluiu a conta. Se ainda falta pagar, guarde o comprovante.";
    expect(status("SETTLE", { courierGone: true, settle })).toMatchObject({ text: "Sem acerto", hint: gone });
    expect(status("PAY", { courierGone: true, settle, pay })).toMatchObject({ text: "Falta pagar", hint: gone });
    expect(status("PAY", { courierGone: true, settle, pay: { ...pay, paidAt: base.now } })).toMatchObject({ text: "Você já pagou", hint: "O motoboy excluiu a conta. Guarde o comprovante." });
  });
  it("ninguém tocou no app: a tela não diz que ele tocou em Cheguei", () => {
    const can = { worked: true } as Card["can"];
    expect(status("MISSED", { can, arrivedAt: base.now }).hint).toContain("tocou em Cheguei");
    expect(status("MISSED", { can })).toMatchObject({ text: "Ninguém conferiu", hint: "Ninguém conferiu João na porta neste dia. O que houve?" });
  });
  it("'não recebi' vem antes de tudo, e some quando ele recebe", () => {
    const unpaid = { at: base.now, reply: null }, pay = { cents: 7200, late: false, dueAt: base.now, paidAt: null, receivedAt: null };
    expect(status("PAY", { unpaid, pay }).text).toBe("Não recebeu");
    expect(status("DONE", { unpaid, pay: { ...pay, receivedAt: base.now } }).text).toBe("Pago");
  });
  it("falta contestada não aparece no perfil dele, e a tela diz isso", () => {
    expect(status("NO_SHOW", { noShow: { at: base.now, reply: "CAME", answerUntil: base.now } }).hint).toContain("não aparece no perfil");
  });
  it("desmarcado em cima da hora: diz o que a loja deve pelo contrato", () => {
    const s = status("CANCELLED", { cancelled: { at: base.now, by: "STORE", kind: "LATE", reason: "" } as unknown as Card["cancelled"], pay: { cents: 3000, late: true, dueAt: base.now, paidAt: null, receivedAt: null } });
    expect(s).toMatchObject({ text: "Falta pagar", hint: "A loja desmarcou. Pelo contrato, a loja paga R$ 30." });
  });
});

describe("o que a loja lê na tela", () => {
  it("MEI é opcional: nunca entra em 'Falta'", () => {
    const glance = (missing: string, mei = false) => renderToStaticMarkup(createElement(Glance, { items: [], mei, missing }));
    expect(glance("curso de motofrete")).toContain("curso de motofrete");
    expect(glance("Falta: curso de motofrete. Não informou: vistoria.").replace(/ class="[^"]*"/g, "")).toContain("<p><b>Falta:</b> curso de motofrete. <b>Não informou:</b> vistoria.</p>");
    expect(glance("curso de motofrete")).not.toContain("MEI");
    expect(glance("")).not.toContain("Falta");
    expect(glance("", true)).toContain("MEI declarado");
  });
  it("com ele trabalhando, o botão diz o que faz: encerra e corta o acesso", () => {
    const d = { ...base, stage: "WORKING", can: { cancel: true, end: true } } as unknown as Card;
    const html = renderToStaticMarkup(createElement(DayCard, { d, terms: {} as Parameters<typeof DayCard>[0]["terms"] }));
    expect(html).toContain("Encerrar e cortar o acesso");
    expect(html).not.toContain("Tive um problema");
  });
  it("não era ele: 'o Vitraa já foi avisado'", () => {
    expect(status("CANCELLED", { cancelled: { at: base.now, by: "STORE", kind: "NOT_SAME_PERSON", reason: "" } as unknown as Card["cancelled"] }).hint).toBe("O dia foi encerrado na porta e o Vitraa já foi avisado.");
    for (const f of [...files, "src/lib/courier/day.ts"]) expect(visible(readFileSync(f, "utf8")), f).not.toMatch(/a gente [^"]*avisada/i);
  });
  it("na tela de pedidos: a faixa leva à conferência do painel; no balcão, à da equipe", () => {
    const days = [{ dayId: "d1", name: "João", photo: null, when: "terça, 12/01, das 18h às 23h", arrived: true, ok: false }];
    expect(renderToStaticMarkup(createElement(DoorStrip, { days }))).toContain('href="/painel/motoboys/porta/d1"');
    expect(renderToStaticMarkup(createElement(DoorStrip, { days, slug: "x" }))).toContain('href="/equipe/x?porta=d1"');
    expect(renderToStaticMarkup(createElement(DoorStrip, { days: [{ ...days[0], ok: true }] }))).toBe("");
  });
});

it("excluir a conta com motoboys marcados: diz antes o que acontece", async () => {
  const { leavingLines } = await import("@/components/painel/courier/leaving");
  expect(leavingLines({ booked: 0, open: 0 })).toEqual([]);
  expect(leavingLines({ booked: 1, open: 1 })).toEqual(["Você tem 1 dia marcado com motoboy. Ele será desmarcado, e o motoboy é avisado.", "Falta confirmar o pagamento de 1 dia de motoboy. Você continua devendo o que combinou: guarde o contrato e o comprovante."]);
  expect(leavingLines({ booked: 3, open: 2 })[0]).toBe("Você tem 3 dias marcados com motoboys. Eles serão desmarcados, e os motoboys são avisados.");
});

it("arquivo do tipo errado no cadastro: diz o que serve ali", async () => {
  const { fileProblem } = await import("@/components/motoboy/file-field");
  const MB = 1024 * 1024;
  expect(fileProblem({ type: "text/plain", size: 10 }, true)).toBe("Envie foto (JPG ou PNG) ou PDF.");
  expect(fileProblem({ type: "image/heic", size: 10 }, false)).toBe("Envie uma foto em JPG ou PNG.");
  expect(fileProblem({ type: "application/pdf", size: 10 }, false)).toBe("Aqui precisa ser uma foto, não um PDF.");
  expect(fileProblem({ type: "application/pdf", size: 4 * MB }, true)).toBe("PDF muito grande (máx. 3 MB).");
  for (const type of ["image/jpeg", "image/png", "image/webp"]) expect(fileProblem({ type, size: 10 }, false)).toBeNull();
  expect(fileProblem({ type: "application/pdf", size: MB }, true)).toBeNull();
});

it("histórico: sem respostas é novo na rede; falta aparece como número de dias", () => {
  expect(recordText({ days: 0, stores: 0, reviewed: 0, again: 0, noShows: 0 })).toBe("Novo na rede");
  expect(recordText({ days: 11, stores: 3, reviewed: 9, again: 8, noShows: 1 })).toBe("11 dias em 3 lojas · Em 8 de 9 combinados, a loja chamaria de novo · Não compareceu: 1 de 12 dias");
});
