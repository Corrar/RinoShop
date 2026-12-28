/**
 * Matrícula e aula experimental de um curso (lib/course.ts): situações, textos, o que o envio aceita e as contas
 * do pacote flexível. Puro: tela, servidor e testes usam as mesmas regras. O app não cobra nada: a mensalidade é
 * paga direto à escola.
 */
import { z } from "zod";
import { windowOf } from "./calendar-grid";
import { classWhen, MAX_TRIAL_LESSONS, type ClassTime, type Course } from "./course";
import { money } from "./format";
import { availabilityInput, lessonChoicesInput, perWeekInput, proInput } from "./lesson-input";
import { packLimits, trialUntil, trialUse, weekStart, type LessonLimits, type TrialUse } from "./lesson-rules";
import { parseSlot, slotPassed } from "./preferred-slot";
import { slotInstant } from "./scheduled-order";
import { DEFAULT_ZONE, type StoreZone } from "./store-zone";
import { normalize, phoneDigits } from "./utils";

export type EnrollKind = "ENROLL" | "TRIAL";
export type EnrollStatus = "NEW" | "WAITLIST" | "CONFIRMED" | "DECLINED" | "CANCELLED" | "DONE";
export type LessonStatus = "BOOKED" | "DONE" | "MISSED" | "CANCELLED";

export const STUDENT_NAME_MAX = 80;
export const ENROLL_NOTE_MAX = 300;
export const ENROLL_REPLY_MAX = 300;

/** ainda em andamento: pedido, espera ou aluno da escola */
export const LIVE_ENROLL_STATUS: EnrollStatus[] = ["NEW", "WAITLIST", "CONFIRMED"];
/** ocupam vaga na turma (só matrícula; experimental nunca ocupa); na espera, só com a vaga guardada (holdUntil) */
export const SEAT_ENROLL_STATUS: EnrollStatus[] = ["NEW", "CONFIRMED"];
export const isLiveEnrollment = (s: string) => (LIVE_ENROLL_STATUS as string[]).includes(s);
export const seatHeld = (e: { status: string; holdUntil?: Date | null }, now = new Date()) => e.status === "WAITLIST" && !!e.holdUntil && e.holdUntil > now;
export const takesSeat = (e: { kind: string; status: string; holdUntil?: Date | null }, now = new Date()) => e.kind === "ENROLL" && ((SEAT_ENROLL_STATUS as string[]).includes(e.status) || seatHeld(e, now));

const CUSTOMER: Record<EnrollStatus, string> = {
  NEW: "Esperando a escola",
  WAITLIST: "Na lista de espera",
  CONFIRMED: "Matrícula confirmada",
  DECLINED: "A escola não vai atender",
  CANCELLED: "Pedido cancelado",
  DONE: "Curso encerrado",
};
const STORE: Record<EnrollStatus, string> = {
  NEW: "Esperando sua resposta",
  WAITLIST: "Na lista de espera",
  CONFIRMED: "Matrícula confirmada",
  DECLINED: "Você recusou",
  CANCELLED: "Você cancelou",
  DONE: "Curso encerrado",
};
const TRIAL: Partial<Record<EnrollStatus, string>> = { CONFIRMED: "Experimental confirmada", DONE: "Experimental encerrada" };

/** Situação como o aluno (padrão) ou a escola lê */
export function enrollStatusText(e: { kind: string; status: string; cancelledBy?: string | null }, who: "CUSTOMER" | "STORE" = "CUSTOMER"): string {
  const s = e.status as EnrollStatus;
  if (e.kind === "TRIAL" && TRIAL[s]) return TRIAL[s];
  if (s === "CANCELLED" && who === "STORE" && e.cancelledBy === "CUSTOMER") return "O aluno cancelou";
  if (s === "CANCELLED" && who === "CUSTOMER" && e.cancelledBy === "STORE") return "A escola cancelou";
  return (who === "STORE" ? STORE : CUSTOMER)[s] ?? "";
}

export const ENROLL_KIND_LABEL: Record<EnrollKind, string> = { ENROLL: "Matrícula", TRIAL: "Aula experimental" };
export const LESSON_STATUS_LABEL: Record<LessonStatus, string> = { BOOKED: "Marcada", DONE: "Dada", MISSED: "Faltou", CANCELLED: "Desmarcada" };

/** Fica escrito na tela da matrícula: o app só mostra os valores */
export const PAY_SCHOOL_TEXT = "Você paga direto à escola. O Vitraa não cobra nada.";

/* ------------------------------ o envio ------------------------------ */

const line = (max: number) =>
  z
    .string()
    .max(max * 4)
    .transform((s) => s.replace(/\s+/g, " ").trim())
    .pipe(z.string().max(max, `Use até ${max} letras.`));

const person = {
  storeId: z.string().min(1).max(40),
  productId: z.string().min(1).max(40),
  /** null no curso de horário flexível */
  classId: z.string().min(1).max(40).nullable().default(null),
  idemKey: z.string().min(16).max(64).regex(/^[\w-]+$/),
  studentName: line(STUDENT_NAME_MAX).refine((s) => s.length >= 2, "Informe o nome de quem vai estudar."),
  /** aluno menor de 18: quem envia é o responsável */
  minor: z.boolean().default(false),
  guardianName: line(STUDENT_NAME_MAX).default(""),
  /** só dígitos, sem o 55 nem o zero do DDD, como no pedido */
  phone: z
    .string()
    .max(30)
    .transform((v) => phoneDigits(v))
    .refine((d) => d.length >= 10 && d.length <= 11, "Informe seu WhatsApp com DDD."),
  note: z.string().trim().max(ENROLL_NOTE_MAX, `Use até ${ENROLL_NOTE_MAX} letras.`).default(""),
};
const guardian = (v: { minor: boolean; guardianName: string }) => !v.minor || v.guardianName.length >= 2;
const NO_GUARDIAN = { path: ["guardianName"], message: "Informe o nome do responsável." };
/** adulto não tem responsável: o que veio no campo escondido não é guardado */
const onlyMinor = <T extends { minor: boolean; guardianName: string }>(v: T): T => ({ ...v, guardianName: v.minor ? v.guardianName : "" });

/** O que a pessoa viu ao pedir: valores e horário. Mudou no banco, ela confere antes de enviar */
export const offerSeen = (price: number, c: Course, klass: ClassTime | null): string =>
  [price, c.enrollFee ?? 0, c.material ?? 0, klass ? classWhen(klass) : c.format === "FLEX" ? `${c.lessonsMonth}x${c.lessonMin}` : ""].join("|");

/** As regras da experimental que a pessoa viu (TrialPlan.seen). Mudaram com a página aberta: ela confere antes de enviar */
export const trialSeen = (c: Course): string => [c.trialLessons, c.trialDays ?? 0, c.lessonMin, c.trialInClass ? "turma" : "", c.whoBooks].join("|");

export const enrollInputSchema = z
  .object({
    ...person,
    /** turma cheia: a pessoa tocou em "Entrar na lista de espera" */
    waitlist: z.boolean().default(false),
    /** offerSeen da tela (ausente = página aberta antes desta versão) */
    seen: z.string().max(200).optional(),
  })
  .refine(guardian, NO_GUARDIAN)
  .transform(onlyMinor);
export type EnrollInput = z.output<typeof enrollInputSchema>;

/**
 * O pedido de experimentais, com uma ou várias aulas. O aluno marca: `lessons` vem
 * cheia. A escola marca, ou nenhum horário serviu: `lessons` vazia e `availability` diz quando ele pode. Na turma:
 * `classId` e as aulas dela em `lessons`.
 */
export const trialRequestSchema = z
  .object({
    ...person,
    lessons: lessonChoicesInput(MAX_TRIAL_LESSONS),
    availability: availabilityInput,
    perWeek: perWeekInput,
    /** professor que o aluno prefere, quando é a escola que marca */
    professionalId: proInput,
    /** TrialPlan.seen, sem mexer (ausente = a tela não carregou o plano) */
    seen: z.string().max(100).optional(),
  })
  .refine(guardian, NO_GUARDIAN)
  .refine((v) => v.lessons.length > 0 || v.availability.length > 0, { path: ["availability"], message: "Marque os dias em que você pode." })
  .transform(onlyMinor);
export type TrialRequest = z.output<typeof trialRequestSchema>;

/** Campos que a tela mostra com erro embaixo */
export const ENROLL_FIELDS = ["studentName", "guardianName", "phone", "note", "classId", "slot", "lessons", "availability"] as const;
export type EnrollField = (typeof ENROLL_FIELDS)[number];
export type EnrollErrors = Partial<Record<EnrollField, string>>;

const words = (s: string) => normalize(s).split(/\s+/).filter(Boolean);
/** "Ana" e "Ana Souza" são a mesma pessoa; "Ana Clara" e "Ana Julia" (irmãs no mesmo telefone) não */
export function samePerson(a: string, b: string): boolean {
  const [x, y] = [words(a), words(b)];
  if (!x.length || !y.length) return false;
  return x.slice(0, Math.min(x.length, y.length)).every((w, i) => w === y[i]);
}

/* ------------------------------ prazos ------------------------------ */

/**
 * O aluno cancela sozinho enquanto a escola não respondeu. Matrícula confirmada é combinado com a escola; as
 * experimentais dá para cancelar enquanto houver aula por vir (ou nenhuma), para o lugar não ficar guardado à toa.
 */
export function canCustomerCancel(e: { kind: string; status: string; askedAt?: Date | null; lessons?: readonly { slot: string; status: string }[] }, now = new Date(), tz: StoreZone = DEFAULT_ZONE): boolean {
  if (e.kind !== "TRIAL") return e.status === "NEW" || e.status === "WAITLIST";
  if (e.status !== "NEW" && e.status !== "CONFIRMED") return false;
  const lessons = (e.lessons ?? []).filter((l) => l.status !== "CANCELLED");
  return !lessons.length || !!e.askedAt || lessons.some((l) => l.status === "BOOKED" && !slotPassed(parseSlot(l.slot)!, now, tz));
}

/** `changeHours`: o prazo da agenda da escola (null = só falando com ela) */
export function lessonCancelable(l: { slot: string; status: string }, changeHours: number | null | undefined, now = new Date(), tz: StoreZone = DEFAULT_ZONE): boolean {
  if (l.status !== "BOOKED" || !changeHours) return false;
  const at = slotInstant(l.slot, tz);
  return at !== null && now.getTime() <= at.getTime() - changeHours * 3_600_000;
}

/* ------------------------------ pacote flexível ------------------------------ */

export type MonthUse = { /** "AAAA-MM" */ month: string; used: number; left: number };
export const lessonMonth = (slot: string) => slot.slice(0, 7);

/** Aulas do mês: marcada, dada e falta contam; desmarcada não */
export function monthUse(lessons: readonly { slot: string; status: string }[], perMonth: number, month: string): MonthUse {
  const used = lessons.filter((l) => l.status !== "CANCELLED" && lessonMonth(l.slot) === month).length;
  return { month, used, left: Math.max(0, perMonth - used) };
}

const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export const monthName = (month: string) => MONTHS[Number(month.slice(5, 7)) - 1] ?? "";

/** "Restam 3 de 8 aulas em dezembro" */
export function monthUseText(u: MonthUse): string {
  const all = u.used + u.left;
  if (!u.left) return `Você já marcou as ${all} aulas de ${monthName(u.month)}`;
  return `${u.left === 1 ? "Resta 1" : `Restam ${u.left}`} de ${all} ${all === 1 ? "aula" : "aulas"} em ${monthName(u.month)}`;
}

/* ------------------------------ quanto falta marcar ------------------------------ */

/** o mais que se marca de uma vez */
export const MAX_LESSONS_AT_ONCE = 31;

export type LessonUse = {
  /** no pacote, já com espaço para as aulas do mês (packLimits) */
  limits: LessonLimits;
  /** experimentais (null no pacote) */
  trial: TrialUse | null;
  /** último dia das experimentais */
  until: string | null;
  /** pacote: os meses que a agenda alcança */
  months: MonthUse[];
  /** quantas dá para marcar agora */
  toBook: number;
};
type Used = { kind: string; status: string; lessonsMonth: number | null; lessonsTotal: number | null; trialDays: number | null; missCounts: boolean; lessons: readonly { slot: string; status: string }[] };

/** A conta das aulas de uma matrícula ou experimental (null = matrícula em turma, sem aula para marcar) */
export function lessonUse(e: Used, rules: LessonLimits, today: string): LessonUse | null {
  const open = e.status === "NEW" || e.status === "CONFIRMED";
  if (e.kind === "TRIAL") {
    const trial = trialUse(e.lessons, e.lessonsTotal ?? 1, e.missCounts);
    const until = trialUntil(e.lessons, e.trialDays);
    return { limits: rules, trial, until, months: [], toBook: open && (!until || until >= today) ? trial.left : 0 };
  }
  if (!e.lessonsMonth) return null;
  const limits = packLimits(rules, e.lessonsMonth);
  const days = windowOf(today, limits.daysAhead + 1);
  const months = [...new Set(days.map(lessonMonth))].map((m) => monthUse(e.lessons, e.lessonsMonth!, m));
  // no fim do mês sobram poucos dias, e a semana já cheia não recebe mais: só promete o que cabe
  const live = e.lessons.filter((l) => l.status !== "CANCELLED").map((l) => l.slot.slice(0, 10));
  const weekLeft = new Map<string, number>();
  let fits = 0;
  for (const { month, left } of months) {
    const byWeek = new Map<string, number>();
    for (const d of days) if (lessonMonth(d) === month) byWeek.set(weekStart(d), (byWeek.get(weekStart(d)) ?? 0) + Math.max(0, (limits.perDay ?? Infinity) - live.filter((x) => x === d).length));
    let here = 0;
    for (const [week, room] of byWeek) {
      const free = weekLeft.get(week) ?? Math.max(0, (limits.perWeek ?? Infinity) - live.filter((x) => weekStart(x) === week).length);
      const n = Math.min(left - here, room, free);
      here += n;
      weekLeft.set(week, free - n);
    }
    fits += here;
  }
  return { limits, trial: null, until: null, months, toBook: open ? Math.min(MAX_LESSONS_AT_ONCE, fits) : 0 };
}

/* ------------------------------ textos e links ------------------------------ */

/** "Matrícula R$ 50,00 · Material R$ 180,00" */
export const feesText = (c: { enrollFee: number | null; material: number | null }) =>
  [c.enrollFee && `Matrícula ${money(c.enrollFee)}`, c.material && `Material ${money(c.material)}`].filter(Boolean).join(" · ");

export const enrollHref = (id: string, token: string | null) => `/matricula/${encodeURIComponent(id)}${token ? `?t=${encodeURIComponent(token)}` : ""}`;
/** Começa em /painel/pedidos: o aviso do atendente troca por /equipe/<loja> (push.ts) */
export const enrollPanelUrl = (id: string) => `/painel/pedidos/matriculas?matricula=${encodeURIComponent(id)}`;

/** Texto digitado não vira negrito no WhatsApp, e "Pedido #12" não parece um pedido da loja para o robô */
const plain = (s: string) => s.replace(/\*/g, "∗").replace(/_/g, "ˍ").replace(/~/g, "∼").replace(/`/g, "ˋ").replace(/#/g, "nº ");

export type EnrollMessage = {
  id: string;
  storeName: string;
  kind: string;
  status: string;
  courseName: string;
  classText: string;
  studentName: string;
  guardianName: string;
  /** aula experimental: "quinta, 31/12, às 19:00" ("" = matrícula) */
  slotText: string;
  origin: string;
};

/** Aluno → escola, depois de enviar. Leva o link do painel (que pede login), nunca o do aluno */
export function enrollRequestMessage(m: EnrollMessage): string {
  const what = m.kind === "TRIAL" ? "Aula experimental" : m.status === "WAITLIST" ? "Lista de espera" : "Pedido de matrícula";
  return [
    `*${what}* em ${plain(m.storeName)}`,
    "",
    plain(m.courseName),
    ...(m.classText ? [plain(m.classText)] : []),
    ...(m.slotText ? [`Dia da aula: ${m.slotText}`] : []),
    "",
    `Aluno: ${plain(m.studentName)}`,
    ...(m.guardianName ? [`Responsável: ${plain(m.guardianName)}`] : []),
    "",
    `Responder pelo Vitraa: ${m.origin}${enrollPanelUrl(m.id)}`,
  ].join("\n");
}

/** Escola → aluno. Sem o link com segredo: o telefone pode ser de outra pessoa */
export function enrollReplyMessage(m: EnrollMessage & { customerName: string }): string {
  const first = m.customerName.trim().split(/\s+/)[0] ?? "";
  return [
    `Oi${first ? `, ${plain(first)}` : ""}! Aqui é ${plain(m.storeName)}.`,
    "",
    `${m.kind === "TRIAL" ? "Sobre a aula experimental" : "Sobre a matrícula"} de ${plain(m.studentName)} em ${plain(m.courseName)}:`,
    `${enrollStatusText(m)}.`,
    ...(m.slotText ? [`Dia da aula: ${m.slotText}`] : []),
  ].join("\n");
}
