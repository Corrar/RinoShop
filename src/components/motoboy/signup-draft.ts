import { splitBike } from "@/lib/courier/bike-models";
import type { About } from "./about-fields";
import { SIGNUP_STEPS } from "./signup-steps";

/**
 * Rascunho do cadastro no próprio aparelho, para quem sai no meio (buscar a CNH, por exemplo). CPF, CNPJ do MEI, arquivos,
 * código de e-mail e caixas de aceite nunca entram: só passa o que está nas listas abaixo. É de uma conta só, vale 24
 * horas e sai ao enviar e quando a conta sai do aparelho (site/cart/device-account.ts).
 */

const PREFIX = "vitraa:cadastro-motoboy:";
const LIFE_MS = 24 * 60 * 60 * 1000;

type YesNo = "yes" | "no";
export type One = { birth: string; expires: string; citySlug: string; catA: YesNo | null; twoYears: YesNo | null; ear: YesNo | null };
type DraftAbout = Omit<About, "cpf" | "meiCnpj">;
/** `again`: digitou, mas não fica no aparelho; na volta, a tela pede de novo */
export type SignupDraft = { step: number; one: One; about: DraftAbout; again: { cpf: boolean; mei: boolean } };
export type SignupAnswers = Omit<SignupDraft, "about"> & { about: About };

const text = (v: unknown) => (typeof v === "string" ? v.slice(0, 200) : "");
const among = <T extends string>(v: unknown, list: readonly T[]): T | null => list.find((x) => x === v) ?? null;
const YES_NO = ["yes", "no"] as const, HAS = ["DECLARED", "NO", "UNKNOWN"] as const;
const record = (v: unknown) => (v && typeof v === "object" ? v : {}) as Record<string, unknown>;

/** Serve à ida e à volta: o que não está escrito aqui não entra no aparelho nem na tela */
function clean(v: unknown): SignupDraft {
  const o = record(v), one = record(o.one), a = record(o.about), again = record(o.again);
  // de antes das listas: a marca vinha junto do modelo
  const bike = typeof a.bikeBrand === "string" ? { brand: text(a.bikeBrand), model: text(a.bikeModel) } : splitBike(text(a.bikeModel));
  return {
    step: Math.min(SIGNUP_STEPS.length, Math.max(1, Math.trunc(Number(o.step)) || 1)),
    one: { birth: text(one.birth), expires: text(one.expires), citySlug: text(one.citySlug), catA: among(one.catA, YES_NO), twoYears: among(one.twoYears, YES_NO), ear: among(one.ear, YES_NO) },
    about: {
      legalName: text(a.legalName), publicName: text(a.publicName), phone: text(a.phone), alsoCities: Array.isArray(a.alsoCities) ? a.alsoCities.filter((c) => typeof c === "string").slice(0, 20) : [],
      hasBike: among(a.hasBike, YES_NO), bikeBrand: bike.brand, bikeModel: bike.model, bikeColor: text(a.bikeColor), bikeYear: text(a.bikeYear), plate: text(a.plate), hasBag: a.hasBag === true ? "yes" : among(a.hasBag, YES_NO),
      course: among(a.course, HAS), redPlate: among(a.redPlate, HAS), inspection: among(a.inspection, HAS), dailyFrom: text(a.dailyFrom), deliveryFrom: text(a.deliveryFrom),
    },
    again: { cpf: again.cpf === true, mei: again.mei === true },
  };
}

const fresh = (at: unknown, now: number) => typeof at === "number" && now >= at && now - at < LIFE_MS;

function load(key: string): Record<string, unknown> {
  try {
    return record(JSON.parse(window.localStorage.getItem(key) ?? "null"));
  } catch {
    return {};
  }
}
function drop(key: string) {
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* bloqueado: nada foi guardado */
  }
}

/** `base`: a última mudança do cadastro no servidor que esta tela viu */
export function saveSignupDraft(account: string, base: string, answers: SignupAnswers, now = Date.now()) {
  try {
    window.localStorage.setItem(PREFIX + account, JSON.stringify({ ...clean(answers), account, base, at: now }));
  } catch {
    // cheio ou bloqueado: segue só na tela. O que ficou é mais velho do que ela
    drop(PREFIX + account);
  }
}

/** Se o cadastro mudou no servidor depois do rascunho, vale o servidor. A comparação não depende do relógio do aparelho */
export function readSignupDraft(account: string, base: string, now = Date.now()): SignupDraft | null {
  const o = load(PREFIX + account);
  if (o.account === account && o.base === base && fresh(o.at, now)) return clean(o);
  drop(PREFIX + account);
  return null;
}

/** Tira do aparelho os rascunhos vencidos e os de outras contas; sem `keep`, todos */
export function clearSignupDrafts(keep = "", now = Date.now()) {
  try {
    const s = window.localStorage;
    const keys = Array.from({ length: s.length }, (_, i) => s.key(i)).filter((k): k is string => k !== null && k.startsWith(PREFIX));
    for (const k of keys) if (k !== PREFIX + keep || !fresh(load(k).at, now)) drop(k);
  } catch {
    /* bloqueado: nada foi guardado */
  }
}
