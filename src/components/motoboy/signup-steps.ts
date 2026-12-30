import type { SignupView } from "@/lib/courier/profile";
import { openAsks } from "@/lib/courier/rules";

/** As telas do cadastro, na ordem, e os campos do servidor que cada uma responde */
export const SIGNUP_STEPS = [
  { key: "you", label: "Você", fields: ["birth", "citySlug"] },
  { key: "cnh", label: "Sua CNH", fields: ["catA", "twoYears", "ear", "expires"] },
  { key: "name", label: "Seus dados", fields: ["legalName", "publicName", "cpf"] },
  { key: "contact", label: "Contato e cidades", fields: ["phone", "alsoCities"] },
  { key: "bike", label: "Moto e bag", fields: ["hasBike", "bikeBrand", "bikeModel", "bikeColor", "bikeYear", "plate", "hasBag"] },
  { key: "course", label: "Curso e placa", fields: ["course", "redPlate", "inspection"] },
  { key: "pay", label: "Valores e MEI", fields: ["dailyFrom", "deliveryFrom", "meiCnpj"] },
  { key: "files", label: "Foto da CNH", fields: ["CNH", "CNH_BACK", "SELFIE", "PHOTO", "COURSE", "BIKE_DOC"] },
  { key: "duty", label: "Quem responde pelo quê", fields: ["liability"] },
  { key: "review", label: "Conferir e enviar", fields: ["truth", "terms", "documents", "email", "code"] },
] as const satisfies readonly { key: string; label: string; fields: readonly string[] }[];

export type StepKey = (typeof SIGNUP_STEPS)[number]["key"];
type Errors = Record<string, string[]>;

export const stepNo = (key: StepKey): number => SIGNUP_STEPS.findIndex((s) => s.key === key) + 1;
const fieldStep = (field: string): number => SIGNUP_STEPS.findIndex((s) => (s.fields as readonly string[]).includes(field)) + 1 || SIGNUP_STEPS.length;

/** A primeira tela com erro */
export const stepOf = (errors: Errors): number => Math.min(SIGNUP_STEPS.length, ...Object.keys(errors).map(fieldStep));

/** O servidor confere os dados todos de uma vez: aqui fica só o que a pessoa já viu */
export const stepErrors = (errors: Errors, step: number): Errors => Object.fromEntries(Object.entries(errors).filter(([k]) => fieldStep(k) <= step));

/** Com rascunho no aparelho: a tela em que parou, sem passar do que o servidor já tem nem do aviso, que se marca a cada envio */
export function resumeStep(step: number, p: SignupView["profile"]): number {
  const last = !p ? stepNo("cnh") : p.files.some((f) => f.kind === "CNH") ? stepNo("duty") : stepNo("files");
  return Math.min(step, last);
}

/** Para quem volta: a primeira tela com algo faltando. Tudo o que decide vem do banco, nada do endereço */
export function firstStep(p: SignupView["profile"]): number {
  if (!p) return 1;
  if (!p.legalName || !p.publicName || !p.cpf) return stepNo("name");
  if (!p.phone) return stepNo("contact");
  if (p.hasBike && !p.plate) return stepNo("bike");
  // os dados são guardados na tela da moto: sem nenhum arquivo, curso e valores podem não ter sido perguntados
  if (!p.files.length && p.key !== "FIX") return stepNo("course");
  const has = (kind: string) => p.files.some((f) => f.kind === kind);
  if (!has("CNH")) return stepNo("files");
  // pediram o verso, que não é obrigatório para todo mundo
  if (p.key === "FIX" && /verso/.test(p.text) && !has("CNH_BACK")) return stepNo("files");
  // pediram correção e ela não é de arquivo: é algum dado digitado
  const typed = p.key === "FIX" ? openAsks(p.asks, p.files.map((f) => f.kind)) : [];
  // selfie ou foto de quem já tinha mandado: só o arquivo novo responde
  if (typed.some((a) => a.files.some((k) => k === "SELFIE" || k === "PHOTO"))) return stepNo("files");
  if (typed.length) return /nascimento/.test(typed[0].text) && !/nome|CPF/.test(typed[0].text) ? stepNo("you") : stepNo("name");
  return stepNo("duty");
}

/** Passo pedido no endereço por quem vai corrigir (?passo=). Os dois últimos não são de corrigir; fora da correção, vale onde a pessoa parou */
export function stepAsked(step: unknown, key: string | undefined): number | null {
  const i = SIGNUP_STEPS.findIndex((s) => s.key === step) + 1;
  return key === "FIX" && i > 0 && i < stepNo("duty") ? i : null;
}
