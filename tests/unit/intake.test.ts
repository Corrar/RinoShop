/** "Pedir para preencher": o que entra na ficha, o que a pessoa vê e o que nunca sai do lugar. */
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { IntakeForm } from "@/components/intake/intake-form";
import { ClientForm } from "@/components/painel/clients/client-form";
import { ClientSheet, type SheetProps } from "@/components/painel/clients/client-sheet";
import { IntakeCard } from "@/components/painel/clients/intake-card";
import { contactPicker, pickContact } from "@/components/painel/clients/pick-contact";
import { OrderTracker } from "@/components/site/order-tracker";
import { intakeFormSchema } from "@/lib/clients/forms";
import { careOf, INTAKE_QUESTIONS, intakeMessage, mergeAnswers, missingData } from "@/lib/clients/intake-text";
import { clientDataSchema, intakeDataSchema } from "@/lib/clients/types";

vi.mock("@/app/painel/pacientes/[id]/monthly-actions", () => ({}));
vi.mock("next/navigation", async (orig) => ({ ...(await orig<object>()), useRouter: () => ({ refresh() {} }) }));
vi.mock("@/app/(site)/pedido/[id]/actions", () => ({ amIWatching: null, cancelMyOrder: null, fillMyIntake: null, unwatchMyOrder: null, watchMyOrder: null }));
vi.mock("@/app/painel/pacientes/actions", () => ({ archiveClient: async () => null, saveClientForm: async () => null, removeClient: async () => null }));
vi.mock("@/app/painel/agenda/visit-actions", () => ({ saveVisit: vi.fn(), changeVisit: vi.fn() }));
vi.mock("@/app/ficha/[id]/actions", () => ({ sendIntake: async () => ({ state: "ok" }) }));
vi.mock("@/app/painel/pacientes/[id]/actions", () => ({ askIntake: async () => null, stopIntake: async () => null, applyIntake: async () => null, sawIntake: async () => null }));

const TODAY = "2026-12-30";
const sheet = (o: object = {}) => clientDataSchema.parse(o);
const said = (o: object = {}) => intakeDataSchema.parse({ birth: "1990-05-10", about: {}, consent: { at: "2026-12-30T12:00:00.000Z", text: "Autorizo." }, ...o });
const read = (o: object) => intakeFormSchema(TODAY).safeParse({ birth: "1990-05-10", consent: true, ...o });

describe("mescla", () => {
  it("enche só o que está vazio", () => {
    const r = mergeAnswers(sheet(), said({ sex: "F", goal: "Mais energia", about: { allergies: "Leite", routine: "Trabalho à noite" } }), TODAY);
    expect(r).toMatchObject({ birth: "1990-05-10", sex: "F", goal: "Mais energia", guardian: null, about: { allergies: "Leite", conditions: "", routine: "Trabalho à noite", note: "" } });
  });

  it("nunca troca o que a profissional escreveu", () => {
    const was = sheet({ birth: "1980-01-02", sex: "M", goal: "Dormir", about: { allergies: "Glúten", note: "só minha" } });
    const r = mergeAnswers(was, said({ sex: "F", goal: "Outro", about: { allergies: "Leite", avoids: "Peixe" } }), TODAY);
    expect(r).toEqual({ ...was, about: { ...was.about, avoids: "Peixe" } });
  });

  it("responsável só entra em ficha de menor, e completa o telefone que ela já tinha", () => {
    const kid = said({ birth: "2016-03-02", guardian: "Rui Modelo" });
    expect(mergeAnswers(sheet(), kid, TODAY).guardian).toEqual({ name: "Rui Modelo", phone: "" });
    expect(mergeAnswers(sheet({ guardian: { name: "", phone: "18991112222" } }), kid, TODAY).guardian).toEqual({ name: "Rui Modelo", phone: "18991112222" });
    expect(mergeAnswers(sheet({ guardian: { name: "Bia", phone: "" } }), kid, TODAY).guardian).toEqual({ name: "Bia", phone: "" });
    expect(mergeAnswers(sheet({ birth: "1980-01-02" }), kid, TODAY).guardian).toBeNull();
  });

  it("falta dado enquanto não há nascimento, sexo ou nada sobre a saúde", () => {
    const full = { birth: "1990-05-10", sex: "F", about: { allergies: "Não" } };
    expect(missingData(sheet())).toBe(true);
    expect(missingData(sheet(full))).toBe(false);
    for (const k of ["birth", "sex", "about"]) expect(missingData(sheet({ ...full, [k]: undefined }))).toBe(true);
  });
});

describe("respostas", () => {
  it("nascimento de verdade e autorização são obrigatórios; o resto, não", () => {
    expect(read({}).success).toBe(true);
    for (const o of [{ birth: "" }, { birth: "2026-02-30" }, { birth: "2027-01-01" }, { birth: "1800-01-01" }, { consent: false }, { consent: undefined }, { goal: "x".repeat(201) }]) expect(read(o).success).toBe(false);
  });

  it("menor de 18 precisa do nome do responsável; adulto não leva responsável", () => {
    const kid = read({ birth: "2016-03-02" });
    expect(kid.error?.issues[0].path).toEqual(["guardian"]);
    expect(read({ birth: "2016-03-02", guardian: " Rui  Modelo " }).data).toMatchObject({ guardian: "Rui Modelo" });
    expect(read({ guardian: "Rui" }).data).toMatchObject({ guardian: "" });
  });

  it("não aceita a observação interna", () => {
    expect(JSON.stringify(read({ note: "x-interna", about: { note: "x-interna" } }).data)).not.toContain("x-interna");
    expect(INTAKE_QUESTIONS.map((q) => q.key)).toEqual(["allergies", "conditions", "medicines", "avoids", "routine"]);
  });
});

describe("mensagem e privacidade", () => {
  it("a mensagem só tem o primeiro nome e o link", () => {
    expect(intakeMessage("Bia Modelo da Silva", "https://x.test/f")).toBe("Olá, Bia! Para adiantar seu atendimento, preencha por aqui: https://x.test/f");
  });

  it("ao responsável, diz de quem é o atendimento", () => {
    expect(intakeMessage("Rui Modelo", "https://x.test/f", "Teo")).toBe("Olá, Rui! Para adiantar o atendimento de Teo, preencha por aqui: https://x.test/f");
    // nome que não parece de gente não vai na mensagem
    expect(intakeMessage("", "https://x.test/f", "")).toBe("Olá! Para adiantar o atendimento de quem está com você, preencha por aqui: https://x.test/f");
    const teo = { name: "Teo Modelo", phone: "" };
    expect(careOf(teo, sheet({ guardian: { name: "Rui", phone: "18991112222" } }), TODAY)).toBe("Teo");
    expect(careOf({ ...teo, phone: "18993334444" }, sheet({ birth: "2016-03-02" }), TODAY)).toBe("Teo");
    expect(careOf({ ...teo, phone: "18993334444" }, sheet({ birth: "1990-05-10" }), TODAY)).toBeNull();
  });

  it("título neutro, fora dos buscadores, sem referência, sem cópia no aparelho e sem a casca do site", async () => {
    const { metadata } = await import("@/app/ficha/[id]/page");
    expect(metadata).toMatchObject({ title: "Adiante seu atendimento", robots: { index: false, follow: false }, referrer: "no-referrer" });
    expect(readFileSync("src/app/ficha/[id]/page.tsx", "utf8")).not.toMatch(/OfflineCopy|SiteChrome/);
    const saved = /const SAVED_PATH = \/(.+)\/;/.exec(readFileSync("public/sw.js", "utf8"));
    expect(new RegExp(saved![1]).test("/ficha/abc")).toBe(false);
  });
});

describe("telas", () => {
  it("o formulário mostra a profissional e as perguntas, uma linha cada", () => {
    const h = renderToStaticMarkup(createElement(IntakeForm, { id: "i1", token: "t", pro: "Lia Exemplo", today: TODAY }));
    expect(h).toContain("Lia Exemplo");
    for (const q of INTAKE_QUESTIONS) expect(h).toContain(q.ask);
    expect(h).not.toContain("<textarea");
    expect(h).not.toContain("responsável");
    expect(h).toMatch(/type="checkbox"/);
  });

  it("para o responsável, a página diz de quem é e já pede o nome dele", () => {
    const h = renderToStaticMarkup(createElement(IntakeForm, { id: "i1", token: "t", pro: "Lia Exemplo", today: TODAY, of: "Teo" })).replace(/<!-- -->/g, "");
    expect(h).toContain("Adiante o atendimento de Teo");
    expect(h).toContain('name="guardian"');
    expect(h).toContain("Sou responsável por esta pessoa");
    expect(h).not.toContain("meu atendimento");
  });

  const card = (o: object) => renderToStaticMarkup(createElement(IntakeCard, { clientId: "c1", data: sheet(), today: TODAY, tz: "America/Sao_Paulo", link: null, fresh: null, ...o })).replace(/<!-- -->/g, "");
  it("falta dado: oferece pedir; com link valendo: diz até quando e deixa cancelar; ficha completa: não aparece", () => {
    expect(card({})).toContain("Pedir para preencher");
    const live = card({ link: { id: "i1", expiresAt: new Date("2027-01-06T12:00:00Z") } });
    expect(live).toContain("Link enviado");
    expect(live).toContain("06/01");
    expect(live).toContain("Cancelar");
    expect(live).not.toContain("Pedir para preencher");
    expect(card({ data: sheet({ birth: "1990-05-10", sex: "F", about: { allergies: "Não" } }) })).toBe("");
  });

  it("preencheu: mostra as respostas até ela ver, e avisa onde a ficha diz outra coisa", () => {
    const fresh = { id: "i1", doneAt: new Date("2026-12-30T12:00:00Z"), answers: said({ sex: "F", goal: "Mais energia", about: { allergies: "Leite" } }) };
    const h = card({ fresh, data: sheet({ birth: "1990-05-10", sex: "F", goal: "Mais energia", about: { allergies: "Glúten" } }) });
    expect(h).toContain("Preencheu hoje");
    expect(h).toContain("Leite");
    expect(h).toContain("Na ficha: Glúten");
    expect(h).not.toContain("Na ficha: Mais energia");
    expect(card({ fresh: { ...fresh, answers: null } })).toContain("não abriram");
  });

  it("guardadas à parte: diz que não entraram e oferece Usar na ficha; depois do Ok, vi, ficam recolhidas", () => {
    const fresh = { id: "i1", seen: false, doneAt: new Date("2026-12-30T12:00:00Z"), answers: said({ sex: "F", held: true, about: { allergies: "Leite" } }) };
    const h = card({ fresh });
    expect(h).toContain("Usar na ficha");
    expect(h).toContain("Ainda não entrou na ficha");
    expect(card({ fresh, data: sheet({ birth: "1980-02-02" }) })).toContain("O nascimento é outro");
    const seen = card({ fresh: { ...fresh, seen: true } });
    expect(seen).toMatch(/^<details/);
    expect(seen).toContain("Respostas do paciente");
    expect(seen).toContain("Leite");
    expect(seen).toContain("Usar na ficha");
    expect(seen).not.toContain("Ok, vi");
    // e ainda dá para pedir de novo
    expect(seen).toContain("Pedir para preencher");
    const used = card({ fresh: { ...fresh, seen: true, answers: said({ sex: "F" }) } });
    expect(used).not.toContain("Usar na ficha");
  });
});

describe("na ficha e no pedido", () => {
  const at = new Date("2026-12-30T12:00:00Z");
  const person = { id: "c1", name: "Bia Modelo", phone: "", returnOn: null, lastSeenOn: null, archived: false, broken: false, createdAt: at, data: sheet() };
  const none = { link: null, fresh: null, answered: false };
  const open = (over: Partial<SheetProps> = {}) =>
    renderToStaticMarkup(createElement(ClientSheet, { client: person, assessments: [], plans: [], reports: [], unread: 0, hasVisits: false, next: null, today: TODAY, tz: "America/Sao_Paulo", intake: none, ...over }));

  it("ficha que não abre ou arquivada não pede nada; com respostas, não oferece apagar", () => {
    expect(open()).toContain("Pedir para preencher");
    expect(open()).toContain("Apagar");
    expect(open({ client: { ...person, broken: true } })).not.toContain("Pedir para preencher");
    expect(open({ client: { ...person, archived: true } })).not.toContain("Pedir para preencher");
    expect(open({ intake: { ...none, answered: true } })).not.toContain("Apagar");
  });

  it("acompanhamento: o cartão só com a ficha esperando e o pedido de pé", () => {
    type Props = Parameters<typeof OrderTracker>[0];
    const show = (status: string, intake?: boolean) =>
      renderToStaticMarkup(
        createElement(OrderTracker, {
          token: "t", pushKey: null, renderedAt: at.getTime(), intake,
          initial: { status, etaMinutes: null, tz: "America/Sao_Paulo", acceptedAt: at.toISOString(), readyAt: null, completedAt: null, cancelledAt: null, cancelledBy: null, cancelReason: null, updatedAt: at.toISOString() } as unknown as Props["initial"],
          order: { id: "o1", number: "1", createdAt: at.toISOString(), mode: "PICKUP", items: [], subtotal: 0, discount: 0, total: 0, customerName: "Bia", store: { href: null, name: "Espaço de Teste", logoUrl: null, brandColor: "#123456", whatsapp: null, phone: null, address: "", openingHours: "" } } as unknown as Props["order"],
        }),
      );
    expect(show("ACCEPTED", true)).toContain("Adiante seu atendimento");
    expect(show("ACCEPTED")).not.toContain("Adiante seu atendimento");
    expect(show("CANCELLED", true)).not.toContain("Adiante seu atendimento");
  });
});

describe("escolher dos contatos", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("só aparece quando o aparelho deixa", () => {
    vi.stubGlobal("navigator", {});
    expect(contactPicker()).toBeNull();
    const select = async () => [];
    vi.stubGlobal("navigator", { contacts: { select } });
    expect(contactPicker()?.select).toBe(select);
    // no servidor nunca: aparece depois, no aparelho
    expect(renderToStaticMarkup(createElement(ClientForm, { client: { name: "", phone: "", data: sheet() }, today: TODAY }))).not.toContain("Escolher dos contatos");
  });

  it("leva só o nome e um telefone, sem o +55; prefere o celular", () => {
    expect(pickContact({ name: ["Bia Modelo"], tel: ["(18) 3528-1111", "+55 18 99111-2222"] })).toEqual({ name: "Bia Modelo", phone: "18991112222" });
    expect(pickContact({ name: ["Rui"], tel: ["18 3528-1111"] })).toEqual({ name: "Rui", phone: "1835281111" });
    expect(pickContact({ name: ["Rui"], tel: ["0 15 18 99111-2222"] })).toEqual({ name: "Rui", phone: "18991112222" });
    expect(pickContact({ name: ["Rui"], tel: ["0 18 99111-2222", "99333-4444"] }, "18")).toEqual({ name: "Rui", phone: "18991112222" });
    expect(pickContact({ name: ["Rui"], tel: [] })).toEqual({ name: "Rui", phone: "" });
    expect(pickContact(undefined)).toBeNull();
  });

  it("sem DDD: vem com o da loja para conferir, ou diz o que falta", () => {
    expect(pickContact({ name: ["Ana"], tel: ["3528-1111", "99111-2222"] }, "18")).toEqual({ name: "Ana", phone: "18991112222", note: "O contato está sem DDD. Confira se é 18." });
    expect(pickContact({ name: ["Ana"], tel: ["99111-2222"] })).toEqual({ name: "Ana", phone: "", note: "Este contato está sem DDD. Escreva o número com DDD." });
    expect(pickContact({ name: ["Ana"], tel: ["190"] }, "18")).toEqual({ name: "Ana", phone: "", note: "Não deu para usar o número deste contato. Escreva com DDD." });
  });

  it("o formulário diz o que estava vazio ao abrir", () => {
    const h = renderToStaticMarkup(createElement(ClientForm, { client: { id: "c1", name: "Bia", phone: "18990000000", data: sheet({ birth: "1990-05-10", about: { allergies: "Leite" } }) }, today: TODAY }));
    expect(h).toContain('name="blank" value="sex,goal,guardianName,guardianPhone,conditions,medicines,avoids,routine,note"');
  });
});
