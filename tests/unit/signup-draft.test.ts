/** Rascunho do cadastro do motoboy no aparelho: volta de onde parou, sem CPF, só para a mesma conta e por um dia. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { About } from "@/components/motoboy/about-fields";
import { clearSignupDrafts, readSignupDraft, saveSignupDraft, type SignupAnswers } from "@/components/motoboy/signup-draft";
import { resumeStep, SIGNUP_STEPS, stepNo } from "@/components/motoboy/signup-steps";
import { settleAccount } from "@/components/site/cart/device-account";
import { NO_PROFILE } from "@/lib/address-sync";
import type { SignupView } from "@/lib/courier/profile";

let store: Map<string, string>;
function memory() {
  store = new Map();
  return { get length() { return store.size; }, key: (i: number) => [...store.keys()][i] ?? null, getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
}
const use = (local: object) => (vi.stubGlobal("window", { localStorage: local }), vi.stubGlobal("localStorage", local));
beforeEach(() => vi.stubGlobal("sessionStorage", memory()));
beforeEach(() => use(memory()));
afterEach(() => (vi.useRealTimers(), vi.unstubAllGlobals()));

const T = Date.parse("2026-12-27T15:00:00Z"), HOUR = 3_600_000;
const about: About = { legalName: "Ivo Prado", publicName: "Ivo", cpf: "529.982.247-25", phone: "(18) 90000-0009", alsoCities: ["piacatu"], meiCnpj: "11.222.333/0001-81", hasBike: "yes", bikeBrand: "Honda", bikeModel: "CG 160", bikeColor: "preta", bikeYear: "2019", plate: "EXE1P01", hasBag: "yes", course: "NO", redPlate: null, inspection: "UNKNOWN", dailyFrom: "90", deliveryFrom: "6" };
const answers: SignupAnswers = { step: 5, one: { birth: "10/03/1995", expires: "20/08/2031", citySlug: "rinopolis", catA: "yes", twoYears: "yes", ear: "yes" }, about, again: { cpf: true, mei: true } };
const save = (more: Partial<SignupAnswers> = {}, account = "ivo", base = "v1", now = T) => saveSignupDraft(account, base, { ...answers, ...more }, now);

describe("guardar e voltar", () => {
  it("volta tudo, menos CPF e MEI, que nunca tocam o aparelho", () => {
    save({ ...answers, boxes: { liability: true }, code: "123456", files: ["CNH"] } as Partial<SignupAnswers>);
    const { cpf: _c, meiCnpj: _m, ...rest } = about;
    expect(readSignupDraft("ivo", "v1", T + HOUR)).toEqual({ ...answers, about: rest });
    expect([...store.values()].join()).not.toMatch(/529|982\.247|222\.333|0001-81|123456|liability|"CNH"/);
  });
  it("vale 24 horas; vencido some do aparelho", () => {
    save();
    expect(readSignupDraft("ivo", "v1", T + 24 * HOUR - 1)).not.toBeNull();
    expect(readSignupDraft("ivo", "v1", T + 24 * HOUR)).toBeNull();
    expect(store.size).toBe(0);
    // relógio do aparelho voltou: não dá para saber a idade
    save();
    expect(readSignupDraft("ivo", "v1", T - 10 * HOUR)).toBeNull();
  });
  it("o servidor mudou depois do rascunho: vale o servidor", () => {
    save();
    expect(readSignupDraft("ivo", "v2", T)).toBeNull();
    expect(store.size).toBe(0);
  });
  it("outra conta não vê", () => {
    save();
    expect(readSignupDraft("bia", "v1", T)).toBeNull();
    // mesmo copiado para a chave da outra
    const [key, text] = [...store][0];
    store.set(key.replace("ivo", "bia"), text);
    expect(readSignupDraft("bia", "v1", T)).toBeNull();
  });
  it("texto estragado ou mexido não quebra nem passa adiante", () => {
    save();
    const key = [...store.keys()][0];
    for (const bad of ["{", "null", "[]", '{"v":1}', '"x"']) {
      store.set(key, bad);
      expect(readSignupDraft("ivo", "v1", T), bad).toBeNull();
    }
    save();
    const o = JSON.parse(store.get(key)!);
    store.set(key, JSON.stringify({ ...o, step: 99, one: { ...o.one, birth: 5, catA: "talvez" }, about: { ...o.about, cpf: "52998224725", legalName: "x".repeat(9000), hasBike: "nave", alsoCities: [1, "piacatu"] } }));
    const d = readSignupDraft("ivo", "v1", T)!;
    expect(d).toMatchObject({ step: SIGNUP_STEPS.length, one: { birth: "", catA: null }, about: { hasBike: null, alsoCities: ["piacatu"] } });
    expect(d.about.legalName.length).toBeLessThanOrEqual(200);
    expect(d.about).not.toHaveProperty("cpf");
  });
  it("rascunho de antes das listas: separa a marca e pergunta a bag de novo a quem não marcou", () => {
    save();
    const key = [...store.keys()][0];
    const o = JSON.parse(store.get(key)!);
    const old = (hasBag: boolean) => {
      const { bikeBrand: _, ...before } = o.about;
      store.set(key, JSON.stringify({ ...o, about: { ...before, bikeModel: "Honda CG 160", hasBag } }));
      return readSignupDraft("ivo", "v1", T)!.about;
    };
    expect(old(true)).toMatchObject({ bikeBrand: "Honda", bikeModel: "CG 160", hasBag: "yes" });
    expect(old(false).hasBag).toBeNull();
  });
  it("armazenamento bloqueado ou cheio não quebra a tela", () => {
    const no = () => { throw new Error("bloqueado"); };
    use({ get length() { return no(); }, key: no, getItem: no, setItem: no, removeItem: no });
    expect(() => (save(), clearSignupDrafts())).not.toThrow();
    expect(readSignupDraft("ivo", "v1", T)).toBeNull();
  });
});

describe("apagar", () => {
  it("ao enviar", () => (save(), clearSignupDrafts(), expect(store.size).toBe(0)));
  it("ao sair ou trocar de conta; quem continua na conta não perde", () => {
    vi.useFakeTimers({ now: T });
    const ivo = { account: "ivo", name: "Ivo", phone: "" };
    const drafts = () => [...store.keys()].filter((k) => k.includes("cadastro")).length;
    settleAccount(ivo);
    save();
    settleAccount(ivo);
    expect(drafts()).toBe(1);
    settleAccount({ account: "bia", name: "Bia", phone: "" });
    expect(drafts()).toBe(0);
    settleAccount(ivo);
    save();
    settleAccount(NO_PROFILE);
    expect(drafts()).toBe(0);
  });
  it("vencido sai na próxima tela do Vitraa, mesmo sem voltar ao cadastro", () => {
    vi.useFakeTimers({ now: T + 25 * HOUR });
    save();
    settleAccount({ account: "ivo", name: "Ivo", phone: "" });
    expect([...store.keys()].some((k) => k.includes("cadastro"))).toBe(false);
  });
});

describe("em que tela volta", () => {
  const p = (more: object = {}) => ({ cpf: "x", files: ["CNH"].map((kind) => ({ kind })), ...more }) as unknown as SignupView["profile"];
  it("na mesma, sem pular o que o servidor ainda não tem", () => {
    expect(resumeStep(stepNo("bike"), p({ files: [] }))).toBe(stepNo("bike"));
    // o aviso precisa ser marcado de novo antes de enviar
    expect(resumeStep(stepNo("review"), p())).toBe(stepNo("duty"));
    expect(resumeStep(stepNo("duty"), p({ files: [] }))).toBe(stepNo("files"));
    expect(resumeStep(stepNo("bike"), null)).toBe(stepNo("cnh"));
  });
});
