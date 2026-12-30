import { maskPhone } from "@/components/painel/phone-mask";
import { phoneDigits } from "@/lib/utils";
import { validCnpj, validCpf } from "@/lib/document";

/* O formato de cada número pedido ao motoboy: como ele aparece enquanto digita, o que falta e se está certo */

const digits = (v: string) => v.replace(/\D/g, "");

export const maskCpf = (v: string) =>
  digits(v).slice(0, 11).replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})\.(\d{3})(\d)/, "$1.$2.$3").replace(/\.(\d{3})(\d{1,2})$/, ".$1-$2");
export const maskCnpj = (v: string) =>
  digits(v).slice(0, 14).replace(/^(\d{2})(\d)/, "$1.$2").replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3").replace(/\.(\d{3})(\d)/, ".$1/$2").replace(/(\d{4})(\d)/, "$1-$2");
/** "10/05/1990" */
export function maskDate(v: string): string {
  const d = digits(v).slice(0, 8);
  return [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join("/");
}
/** "10/05/1990" → "1990-05-10"; incompleta fica vazia, e a tela diz o que falta */
export const dateKey = (v: string) => (/^\d{2}\/\d{2}\/\d{4}$/.test(v) ? v.split("/").reverse().join("-") : "");
/** Celular já nasce com cinco números antes do traço: ele não muda de lugar no último */
export function maskMobile(v: string): string {
  const d = phoneDigits(v).slice(0, 11);
  return d[2] === "9" && d.length > 7 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d[2] === "9" ? `(${d.slice(0, 2)}) ${d.slice(2)}` : maskPhone(v);
}
/** As duas placas: ABC1D23 e ABC-1234. O que não cabe naquele lugar não entra */
export function maskPlate(v: string): string {
  const places = [/[A-Z]/, /[A-Z]/, /[A-Z]/, /\d/, /[A-Z\d]/, /\d/, /\d/];
  let p = "";
  for (const c of v.toUpperCase()) if (places[p.length]?.test(c)) p += c;
  return /\d/.test(p[4] ?? "") ? `${p.slice(0, 3)}-${p.slice(3)}` : p;
}

export type DocKind = "cpf" | "cnpj" | "date" | "phone" | "plate";
export const DOCS: Record<DocKind, { example: string; mask: (v: string) => string; keys: "numeric" | "tel" | "text" }> = {
  cpf: { example: "000.000.000-00", mask: maskCpf, keys: "numeric" },
  cnpj: { example: "00.000.000/0000-00", mask: maskCnpj, keys: "numeric" },
  date: { example: "dd/mm/aaaa", mask: maskDate, keys: "numeric" },
  phone: { example: "(00) 00000-0000", mask: maskMobile, keys: "tel" },
  plate: { example: "ABC1D23", mask: maskPlate, keys: "text" },
};

/** O formato inteiro do que está sendo digitado: fixo e placa antiga têm outro */
const shape = (kind: DocKind, v: string) =>
  kind === "date" ? "dd/mm/aaaa" : (kind === "plate" ? (v.includes("-") ? "ABC-1234" : "ABC1D23") : kind === "phone" && /^\(\d\d\) [^9]/.test(v) ? "(00) 0000-0000" : DOCS[kind].example).replace(/[A-Z\d]/g, "_");
/** O que ainda falta, para mostrar logo depois do que já foi digitado */
export const docRest = (kind: DocKind, v: string) => (v ? shape(kind, v).slice(v.length) : "");

const full = (kind: DocKind, v: string) => v.length === shape(kind, v).length;
const realDate = (v: string) => {
  const key = dateKey(v);
  const d = new Date(`${key}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(key);
};
/** Número inteiro e errado. Pela metade não é erro: a pessoa ainda está digitando */
export function docProblem(kind: DocKind, v: string): string | null {
  if (!full(kind, v)) return null;
  if (kind === "cpf" && !validCpf(digits(v))) return "Este CPF não existe. Confira os números.";
  if (kind === "cnpj" && !validCnpj(digits(v))) return "Este CNPJ não existe. Confira os números.";
  if (kind === "date" && !realDate(v)) return "Esta data não existe. Confira o dia e o mês.";
  return null;
}
export const docDone = (kind: DocKind, v: string) => full(kind, v) && !docProblem(kind, v);

/** Onde o cursor fica depois de formatar: logo após o mesmo número em que ele estava */
export function caretAfter(mask: (v: string) => string, raw: string, caret: number): number {
  const out = mask(raw);
  if (caret >= raw.length) return out.length;
  let left = mask(raw.slice(0, caret)).replace(/[^A-Z\d]/g, "").length;
  let i = 0;
  while (left > 0 && i < out.length) if (/[A-Z\d]/.test(out[i++])) left--;
  return i;
}
