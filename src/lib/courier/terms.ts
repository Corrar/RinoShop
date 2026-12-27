import { z } from "zod";
import { dayStart, localDayKey } from "@/lib/dates";
import { parseMoney } from "@/lib/format";
import { STORE_ZONES, storeZone } from "@/lib/store-zone";
import {
  cleanPlate, isDayKey, JOB_AHEAD_DAYS, JOB_DAYS_MAX, JOB_MAX_HOURS, JOB_MIN_HOURS, MONEY_LIMITS, noteProblem, reais,
} from "./rules";
import type { DayTerm, DealTerms, JobTerms, Result } from "./types";

/**
 * Termos da vaga: o formulário da loja (jobFormSchema → jobTermsFrom) e a leitura do que está guardado
 * (parseJobTerms, parseDealTerms). O campo que não vale para a escolha feita fica null, nunca com um valor
 * esquecido: o código do contrato é calculado sobre estes termos.
 */

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const HOUR_MS = 3_600_000;
const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
/** duração em minutos; terminar "antes" de começar é passar da meia-noite */
const length = (from: string, to: string) => (minutes(to) - minutes(from) + 1440) % 1440 || 1440;

/* ---------- formulário ---------- */

/** valor digitado → centavos; vazio = null; o que não é valor = NaN (cobrado abaixo, só se o campo valer) */
const typedCents = z
  .string()
  .max(20)
  .optional()
  .transform((v) => (v?.trim() ? parseMoney(v) : null));
const checkbox = z.union([z.boolean(), z.string().max(10)]).optional().transform((v) => v === true || v === "on" || v === "1" || v === "true");
const line = (max: number) =>
  z
    .string()
    .optional()
    .transform((s) => (s ?? "").replace(/\s+/g, " ").trim())
    .pipe(z.string().max(max, `Use até ${max} letras.`));
const answer = z.enum(["DECLARED", "NO", "UNKNOWN"]).optional().default("UNKNOWN");

/**
 * O que a tela manda. Dinheiro é o texto digitado ("6,50"); caixa marcada é "on", "1" ou true.
 * `kind` e `slots` valem só na vaga aberta e no "Chamar agora"; o convite ignora os dois.
 */
export const jobFormSchema = z
  .object({
    kind: z.enum(["OPEN", "URGENT"]).optional().default("OPEN"),
    slots: z.coerce.number().int().min(1, "De 1 a 5 motoboys.").max(5, "De 1 a 5 motoboys.").optional().default(1),
    days: z
      .array(z.string().refine(isDayKey, "Confira as datas."))
      .transform((d) => [...new Set(d)].sort())
      .pipe(z.array(z.string()).min(1, "Escolha pelo menos um dia.").max(JOB_DAYS_MAX, `Escolha até ${JOB_DAYS_MAX} dias.`)),
    from: z.string().regex(HHMM, "Informe a hora de começar."),
    to: z.string().regex(HHMM, "Informe a hora de terminar."),
    pay: z.enum(["DELIVERY", "DAILY", "BOTH"], { message: "Escolha a forma de pagar." }),
    daily: typedCents,
    per: typedCents,
    far: typedCents,
    min: typedCents,
    bike: z.enum(["COURIER", "STORE", "ANY"], { message: "Escolha de quem é a moto." }),
    fuel: z.enum(["COURIER", "STORE"]).optional().default("COURIER"),
    fuelHelp: typedCents,
    payWhen: z.enum(["SAME_DAY", "NEXT_DAY", "WEEK"], { message: "Escolha quando paga." }),
    storeModel: line(60),
    storePlate: line(10),
    storeDocOk: z.enum(["YES", "NO", "UNKNOWN"]).optional().default("UNKNOWN"),
    storeRedPlate: answer,
    storeInspection: answer,
    storeInsurance: z.enum(["YES", "NO", "UNKNOWN"]).optional().default("UNKNOWN"),
    area: line(120),
    late: typedCents,
    needsBag: checkbox,
    cardMachine: checkbox,
    cash: checkbox,
    cashMax: typedCents,
    snack: checkbox,
    note: line(2_000),
  })
  .superRefine((f, ctx) => {
    const fail = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    const value = (path: "daily" | "per" | "far" | "min" | "fuelHelp" | "late" | "cashMax", limit: { min: number; max: number }, name: string, needed = false) => {
      const v = f[path];
      if (v === null) return void (needed && fail(path, `Informe ${name}.`));
      if (Number.isNaN(v)) return fail(path, "Valor inválido. Use o formato 12,50.");
      if (v < limit.min || v > limit.max) return fail(path, limit.min ? `O valor vai de ${reais(limit.min)} a ${reais(limit.max)}.` : `O valor vai até ${reais(limit.max)}.`);
      if (needed && v === 0) fail(path, `Informe ${name}.`);
    };
    const long = length(f.from, f.to);
    if (long < JOB_MIN_HOURS * 60 || long > JOB_MAX_HOURS * 60) fail("to", `O horário precisa ter de ${JOB_MIN_HOURS} a ${JOB_MAX_HOURS} horas.`);
    if (f.pay !== "DELIVERY") value("daily", MONEY_LIMITS.daily, "o valor da diária", true);
    if (f.pay !== "DAILY") {
      value("per", MONEY_LIMITS.per, "o valor por entrega", true);
      value("far", MONEY_LIMITS.per, "o valor fora da cidade");
      value("min", MONEY_LIMITS.other, "o mínimo do dia");
    }
    if (f.bike !== "STORE" && f.fuel === "STORE") value("fuelHelp", MONEY_LIMITS.other, "a ajuda de gasolina por dia", true);
    value("late", MONEY_LIMITS.other, "o valor");
    if (f.cash) value("cashMax", MONEY_LIMITS.other, "quanto dinheiro ele leva por saída", true);
    if (f.bike !== "COURIER") {
      if (f.storeModel.length < 2) fail("storeModel", "Informe o modelo da moto.");
      if (!cleanPlate(f.storePlate)) fail("storePlate", "Confira a placa, ex.: ABC1D23.");
    }
    const problem = noteProblem(f.note);
    if (problem) fail("note", problem);
  });
export type JobForm = z.infer<typeof jobFormSchema>;

/** Formulário já conferido → termos, com as horas no relógio da loja. Aqui entram as regras que dependem de hoje */
export function jobTermsFrom(f: JobForm, store: { city: string; state: string }, now: Date): Result<{ terms: JobTerms }> {
  const tz = storeZone(store.state);
  const wrong = (field: string, message: string) => ({ ok: false as const, message, errors: { [field]: [message] } });
  const today = localDayKey(now, tz);
  const last = localDayKey(new Date(now.getTime() + JOB_AHEAD_DAYS * 24 * HOUR_MS), tz);
  if (f.days[0] < today) return wrong("days", "Um dos dias já passou.");
  if (f.days.at(-1)! > last) return wrong("days", `Escolha dias até ${JOB_AHEAD_DAYS} dias à frente.`);
  const days = f.days.map((key): DayTerm => {
    const start = dayStart(key, tz).getTime() + minutes(f.from) * 60_000;
    return { start: new Date(start).toISOString(), end: new Date(start + length(f.from, f.to) * 60_000).toISOString() };
  });
  if (new Date(days[0].start) <= now) return wrong("from", "Este horário de hoje já passou. Escolha outro.");
  const byDelivery = f.pay !== "DAILY";
  const help = f.bike !== "STORE" && f.fuel === "STORE";
  const terms: JobTerms = {
    v: 1,
    tz,
    days,
    pay: f.pay,
    dailyCents: f.pay === "DELIVERY" ? null : f.daily,
    perCents: byDelivery ? f.per : null,
    farCents: byDelivery ? f.far : null,
    // zero é o mesmo que não combinar
    minCents: (byDelivery && f.min) || null,
    fuel: f.bike === "STORE" ? "STORE" : f.fuel,
    fuelCents: help ? f.fuelHelp : null,
    payWhen: f.payWhen,
    bike: f.bike,
    storeBike:
      f.bike === "COURIER"
        ? null
        : { model: f.storeModel, plate: cleanPlate(f.storePlate)!, docOk: f.storeDocOk, redPlate: f.storeRedPlate, inspection: f.storeInspection, insurance: f.storeInsurance },
    area: f.area || store.city,
    lateCents: f.late || null,
    needsBag: f.needsBag,
    cardMachine: f.cardMachine,
    cash: f.cash,
    cashMaxCents: f.cash ? f.cashMax : null,
    snack: f.snack,
    note: f.note,
  };
  return { ok: true, terms };
}

/** Termos da proposta: a moto escolhida e, se for o caso, só os dias desta pessoa */
export function toDealTerms(t: JobTerms, bike: "COURIER" | "STORE", days: DayTerm[] = t.days): DealTerms {
  const own = bike === "COURIER";
  return parseDealTerms({ ...t, days, bike, storeBike: own ? null : t.storeBike, fuel: own ? t.fuel : "STORE", fuelCents: own ? t.fuelCents : null });
}

/* ---------- leitura do que está guardado ---------- */

const instant = z.string().refine((s) => !Number.isNaN(Date.parse(s)) && new Date(s).toISOString() === s);
const cents = z.int().min(0).max(MONEY_LIMITS.other.max).nullable();
const state = z.enum(["CHECKED", "DECLARED", "NO", "UNKNOWN"]);

const stored = z
  .strictObject({
    v: z.literal(1),
    tz: z.enum(STORE_ZONES),
    days: z.array(z.strictObject({ start: instant, end: instant }).refine((d) => d.end > d.start)).min(1).max(JOB_DAYS_MAX),
    pay: z.enum(["DELIVERY", "DAILY", "BOTH"]),
    dailyCents: cents,
    perCents: cents,
    farCents: cents,
    minCents: cents,
    fuel: z.enum(["COURIER", "STORE"]),
    fuelCents: cents,
    payWhen: z.enum(["SAME_DAY", "NEXT_DAY", "WEEK"]),
    bike: z.enum(["COURIER", "STORE", "ANY"]),
    storeBike: z
      .strictObject({ model: z.string(), plate: z.string(), docOk: z.enum(["YES", "NO", "UNKNOWN"]), redPlate: state, inspection: state, insurance: z.enum(["YES", "NO", "UNKNOWN"]) })
      .nullable(),
    area: z.string().min(1),
    lateCents: cents,
    needsBag: z.boolean(),
    cardMachine: z.boolean(),
    cash: z.boolean(),
    cashMaxCents: cents,
    snack: z.boolean(),
    note: z.string(),
  })
  .refine((t) => (t.pay === "DELIVERY") === (t.dailyCents === null))
  .refine((t) => (t.pay === "DAILY") === (t.perCents === null))
  .refine((t) => t.pay !== "DAILY" || (t.farCents === null && t.minCents === null))
  .refine((t) => (t.bike === "COURIER") === (t.storeBike === null))
  .refine((t) => (t.fuel === "STORE" && t.bike !== "STORE") === (t.fuelCents !== null))
  .refine((t) => t.bike !== "STORE" || t.fuel === "STORE")
  .refine((t) => t.cash === (t.cashMaxCents !== null));

/** Lança se o que está no banco não fecha. O erro não repete o conteúdo */
export function parseJobTerms(json: unknown): JobTerms {
  const r = stored.safeParse(json);
  if (!r.success) throw new Error("Termos da vaga em formato desconhecido.");
  return r.data;
}

export function parseDealTerms(json: unknown): DealTerms {
  const t = parseJobTerms(json);
  if (t.bike === "ANY") throw new Error("Termos da proposta sem a moto escolhida.");
  return { ...t, bike: t.bike };
}
