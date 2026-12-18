/**
 * Serviço: duração e perguntas que a loja faz ao cliente (porte do carro, BTUs…).
 * Tudo aqui é puro e tolerante: JSON estranho vira lista vazia, nunca erro.
 */

export const MAX_QUESTIONS = 3;
export const QUESTION_LABEL_MAX = 60;
export const CHOICE_MAX = 6;
export const CHOICE_TEXT_MAX = 40;
export const ANSWER_MAX = 80;

export type QuestionKind = "text" | "yesno" | "choice";
export type ServiceQuestion = { id: string; label: string; kind: QuestionKind; required: boolean; choices?: string[] };
/** pergunta e resposta já resolvidas (é o que fica gravado no pedido) */
export type Answered = { q: string; a: string };

export const YES = "Sim";
export const NO = "Não";

const KINDS: readonly QuestionKind[] = ["text", "yesno", "choice"];
const squash = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const newId = () => Math.random().toString(36).slice(2, 10);

export function parseQuestions(v: unknown): ServiceQuestion[] {
  if (!Array.isArray(v)) return [];
  const out: ServiceQuestion[] = [];
  const seen = new Set<string>();
  for (const raw of v) {
    if (out.length >= MAX_QUESTIONS) break;
    if (!raw || typeof raw !== "object") continue;
    const o = raw as Record<string, unknown>;
    const label = squash(o.label, QUESTION_LABEL_MAX);
    const kind = KINDS.find((k) => k === o.kind);
    if (!label || !kind) continue;
    const id = squash(o.id, 24).replace(/[^A-Za-z0-9_-]/g, "") || newId();
    if (seen.has(id)) continue;
    const q: ServiceQuestion = { id, label, kind, required: o.required === true };
    if (kind === "choice") {
      const choices = [...new Set((Array.isArray(o.choices) ? o.choices : []).map((c) => squash(c, CHOICE_TEXT_MAX)).filter(Boolean))].slice(0, CHOICE_MAX);
      if (choices.length < 2) continue;
      q.choices = choices;
    }
    seen.add(id);
    out.push(q);
  }
  return out;
}

/** 15 a 480 minutos, de 15 em 15; qualquer outra coisa = sem duração */
export function cleanDuration(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isInteger(n) && n >= 15 && n <= 480 && n % 15 === 0 ? n : null;
}

export function durationText(min: number | null | undefined): string {
  if (!min || min <= 0) return "";
  if (min < 60) return `≈ ${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `≈ ${h}h${String(m).padStart(2, "0")}` : `≈ ${h}h`;
}

type MinuteGroup = { min: number; max: number; choices: readonly { minutes?: number }[] };

/**
 * Duração possível de um serviço com opções que somam tempo: do obrigatório mais curto
 * (cada grupo obrigatório escolhe as `min` opções mais rápidas) ao máximo (as `max` mais longas).
 */
export function durationRange(base: number | null | undefined, groups: readonly MinuteGroup[]): { min: number; max: number } {
  if (!base || base <= 0) return { min: 0, max: 0 };
  let lo = base;
  let hi = base;
  for (const g of groups) {
    const m = g.choices.map((c) => (c.minutes && c.minutes > 0 ? c.minutes : 0)).sort((a, b) => a - b);
    lo += m.slice(0, g.min).reduce((s, x) => s + x, 0);
    hi += m.slice(-g.max).reduce((s, x) => s + x, 0);
  }
  return { min: lo, max: hi };
}

/** "≈ 1h" ou, quando as opções mudam o tempo, "≈ 1h a 2h15" */
export function durationRangeText(base: number | null | undefined, groups: readonly MinuteGroup[]): string {
  const r = durationRange(base, groups);
  if (!r.min) return "";
  return r.max > r.min ? `${durationText(r.min)} a ${durationText(r.max).replace("≈ ", "")}` : durationText(r.min);
}

/** Rótulo da pergunta ao lado da resposta: "Modelo do carro:" ou "Já tem o suporte?" (sem "?:") */
export const answerLabel = (q: string) => (/[?:]$/.test(q.trim()) ? q.trim() : `${q.trim()}:`);
export const answerText = (a: Answered) => `${answerLabel(a.q)} ${a.a}`;

/** Confere as respostas do cliente contra as perguntas atuais do serviço */
export function cleanAnswers(
  qs: ServiceQuestion[],
  raw: Record<string, unknown> | undefined,
): { ok: true; answers: Answered[]; key: string } | { ok: false; missing: string } {
  const answers: Answered[] = [];
  const parts: string[] = [];
  for (const q of qs) {
    const given = squash(raw?.[q.id], ANSWER_MAX);
    let a = "";
    if (q.kind === "text") a = given;
    else if (q.kind === "yesno") {
      if (given && given !== YES && given !== NO) return { ok: false, missing: q.label };
      a = given;
    } else {
      if (given && !q.choices?.includes(given)) return { ok: false, missing: q.label };
      a = given;
    }
    if (!a) {
      if (q.required) return { ok: false, missing: q.label };
      continue;
    }
    answers.push({ q: q.label, a });
    parts.push(`${q.id}=${a.toLowerCase()}`);
  }
  return { ok: true, answers, key: parts.join(";") };
}
