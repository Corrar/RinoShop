import { z } from "zod";
import { diffDays } from "@/lib/calendar-grid";
import { cleanMultiline } from "@/lib/multiline";
import { normalize, phoneDigits } from "@/lib/utils";
import { isMinor } from "./intake-text";
import type { ClientData } from "./types";

/** O que a profissional digita nas telas de pacientes. Puro: a tela usa as listas, o servidor usa os esquemas */

/** o Postgres recusa o byte nulo, e os outros invisíveis só atrapalham a busca */
const noControl = (v: string) => v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
export const line = (max: number) =>
  z
    .string()
    .default("")
    .transform((v) => noControl(v).replace(/\s+/g, " ").trim())
    .pipe(z.string().max(max, `Use no máximo ${max} caracteres.`));
export const lines = (max: number) =>
  z
    .string()
    .default("")
    .transform((v) => cleanMultiline(noControl(v)))
    .pipe(z.string().max(max, `Use no máximo ${max} caracteres.`));
export const phone = z
  .string()
  .default("")
  .transform(phoneDigits)
  .refine((d) => !d || d.length === 10 || d.length === 11, "Informe DDD e número.");

const realDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;

/** Partes de "Sobre a pessoa", na ordem da tela, com o limite de cada uma */
export const ABOUT_FIELDS = [
  { key: "allergies", label: "Alergias e intolerâncias", max: 500 },
  { key: "conditions", label: "Doenças", max: 500 },
  { key: "medicines", label: "Remédios e suplementos", max: 500 },
  { key: "avoids", label: "O que não come", max: 500 },
  { key: "routine", label: "Rotina", max: 1000 },
  { key: "note", label: "Observação só para você", max: 2000 },
] as const satisfies readonly { key: keyof ClientData["about"]; label: string; max: number }[];

const birthDay = (today: string) =>
  z
    .string()
    .default("")
    .refine((v) => !v || (realDay(v) && v <= today && v >= "1900-01-01"), "Confira a data de nascimento.");

/** `today`: dia da loja, para não aceitar nascimento no futuro */
export const clientFormSchema = (today: string) =>
  z
    .object({
      name: line(80).refine(Boolean, "Escreva o nome do paciente."),
      phone,
      birth: birthDay(today),
      sex: z.enum(["", "F", "M"]).default(""),
      goal: line(200),
      pregnant: z.string().optional(),
      guardianName: line(80),
      guardianPhone: phone,
      allergies: lines(500),
      conditions: lines(500),
      medicines: lines(500),
      avoids: lines(500),
      routine: lines(1000),
      note: lines(2000),
    })
    .transform(({ name, phone, birth, sex, goal, pregnant, guardianName, guardianPhone, ...about }) => ({
      name,
      phone,
      data: {
        v: 1,
        birth: birth || null,
        sex: sex || null,
        goal,
        pregnant: pregnant === "on" && sex !== "M",
        guardian: guardianName || guardianPhone ? { name: guardianName, phone: guardianPhone } : null,
        about,
      } satisfies ClientData,
    }));

/** Campos da ficha que estavam vazios quando o formulário abriu. O que outra pessoa preencheu neles nesse meio-tempo fica (saveClient) */
export const blankFields = ({ phone, data: d }: { phone: string; data: ClientData }): string[] =>
  Object.entries({ phone, birth: d.birth, sex: d.sex, goal: d.goal, guardianName: d.guardian?.name, guardianPhone: d.guardian?.phone, ...d.about }).flatMap(([k, v]) => (v ? [] : [k]));

/** O que o próprio paciente responde pelo link. A observação interna não está aqui: é só da profissional. `minor`: a ficha é de quem não responde por si */
export const intakeFormSchema = (today: string, minor = false) =>
  z
    .object({
      birth: birthDay(today).refine(Boolean, "Escolha a data de nascimento."),
      sex: z.enum(["", "F", "M"]).default(""),
      goal: line(200),
      guardian: line(80),
      allergies: lines(500),
      conditions: lines(500),
      medicines: lines(500),
      avoids: lines(500),
      routine: lines(1000),
      consent: z.literal(true, "Marque para enviar."),
    })
    .refine((v) => v.guardian || !(minor || isMinor(v.birth, today)), { path: ["guardian"], error: "Escreva o nome do responsável." })
    .transform((v) => ({ ...v, guardian: minor || isMinor(v.birth, today) ? v.guardian : "" }));

/* ------------------------------ começar ------------------------------ */

/** Conselhos regionais de nutrição: 1 a 11 */
export const CRN_REGIONS = Array.from({ length: 11 }, (_, i) => String(i + 1));

export const councilParts = (councilId: string | null | undefined) => {
  const m = /^CRN-(\d{1,2}) (\d+)$/.exec(councilId ?? "");
  return { region: m?.[1] ?? "", number: m?.[2] ?? "" };
};

/** `terms`: a primeira vez pede o aceite; depois, a mesma tela só corrige nome e CRN */
export const startSchema = (terms: boolean) =>
  z
    .object({
      proName: line(80).refine((v) => v.length >= 3, "Escreva seu nome como sai no relatório."),
      region: z
        .string()
        .default("")
        .refine((v) => CRN_REGIONS.includes(v), "Escolha a região."),
      number: z
        .string()
        .default("")
        .transform((v) => v.replace(/[\s.]/g, ""))
        .refine((v) => /^\d{1,6}$/.test(v), "Só os números do CRN."),
      // com default, e não optional: caixa desmarcada não vem no envio, e o campo ausente pularia a conferência
      terms: z
        .string()
        .default("")
        .refine((v) => !terms || v === "on", "Marque para continuar."),
    })
    .transform(({ proName, region, number }) => ({ proName, councilId: `CRN-${region} ${number}` }));

/* ------------------------------ lista ------------------------------ */

/** A busca roda no aparelho: o nome de um paciente não pode ir para o endereço da página */
export function matchesClient(row: { name: string; phone: string }, q: string): boolean {
  const digits = q.replace(/\D/g, "");
  if (digits.length >= 4 && row.phone.includes(digits)) return true;
  const name = normalize(row.name);
  return normalize(q)
    .split(" ")
    .every((w) => name.includes(w));
}

/** "hoje", "ontem", "amanhã", "05/11" ou, longe e em outro ano, "05/11/2025" */
export function whenText(day: string, today: string): string {
  const n = diffDays(today, day);
  if (n === 0) return "hoje";
  if (n === -1) return "ontem";
  if (n === 1) return "amanhã";
  const [y, m, d] = day.split("-");
  return y === today.slice(0, 4) || Math.abs(n) < 180 ? `${d}/${m}` : `${d}/${m}/${y}`;
}
