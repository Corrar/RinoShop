/** Formulário de matrícula: preenchimento pela conta, conferência no aparelho e montagem do envio. Puro (sem tela). */
import type { EnrollField } from "@/lib/enrollment";
import { closedByHours } from "@/lib/hours";
import type { LessonChoice } from "@/lib/lesson-plan";
import type { Availability } from "@/lib/lesson-rules";
import { normalize, phoneDigits } from "@/lib/utils";
import { EMPTY_PLAN, type PlanDraft } from "./lesson-wish";

/** null = ainda não mexeu: vale o que está na conta */
export type EnrollDraft = { studentName: string | null; guardianName: string | null; minor: boolean; note: string; /** as aulas escolhidas, ou quando pode */ plan: PlanDraft };
export const EMPTY_ENROLL: EnrollDraft = { studentName: null, guardianName: null, minor: false, note: "", plan: EMPTY_PLAN };

export type EnrollValues = { studentName: string; guardianName: string; minor: boolean; phone: string; note: string };
type Account = { name: string; phone: string };

/** Quem está no aparelho é o aluno; se o aluno é menor, é o responsável */
export const enrollValues = (d: EnrollDraft, me: Account): EnrollValues => ({
  studentName: d.studentName ?? (d.minor ? "" : me.name),
  guardianName: d.minor ? (d.guardianName ?? me.name) : "",
  minor: d.minor,
  phone: me.phone,
  note: d.note,
});

const first = (s: string) => normalize(s).split(/\s+/)[0] ?? "";

/** Marcou ou desmarcou "menos de 18": o nome da própria pessoa não fica como o do filho */
export function switchMinor(d: EnrollDraft, minor: boolean, me: Account): Partial<EnrollDraft> {
  const self = d.studentName !== null && (!d.studentName.trim() || first(d.studentName) === first(me.name));
  return { minor, ...(self ? { studentName: null } : {}) };
}

/** Na ordem da tela */
export const ENROLL_FORM_FIELDS = ["studentName", "guardianName", "phone", "note"] as const satisfies readonly EnrollField[];
export type EnrollFormField = (typeof ENROLL_FORM_FIELDS)[number];
export type EnrollFormErrors = Partial<Record<EnrollFormField, string>>;

/** As mesmas regras e frases de enrollInputSchema (lib/enrollment.ts), que confere de novo no servidor */
export function checkEnroll(v: EnrollValues): EnrollFormErrors {
  const errors: EnrollFormErrors = {};
  if (v.studentName.trim().length < 2) errors.studentName = "Informe o nome de quem vai estudar.";
  if (v.minor && v.guardianName.trim().length < 2) errors.guardianName = "Informe o nome do responsável.";
  const phone = phoneDigits(v.phone);
  if (phone.length < 10 || phone.length > 11) errors.phone = "Informe seu WhatsApp com DDD.";
  return errors;
}
/** Dados que a conta já tem e passam na conferência: a tela só mostra, sem perguntar de novo */
export const knownPerson = (d: EnrollDraft, me: Account): boolean => !d.minor && !d.studentName && !firstEnrollError(checkEnroll(enrollValues(d, me)));
export const firstEnrollError = (e: EnrollFormErrors): EnrollFormField | null => ENROLL_FORM_FIELDS.find((k) => e[k]) ?? null;

export type EnrollTarget = { storeId: string; productId: string; /** null no curso flexível */ classId: string | null; /** turma cheia: entra na lista de espera */ waitlist: boolean; /** experimental: as aulas escolhidas ou quando o aluno pode */ trial?: TrialAsk };
/** `lessons` vazia = a escola marca, nos horários de `availability` */
export type TrialAsk = { lessons: LessonChoice[]; availability: Availability[]; perWeek: number | null; professionalId: string | null };

export const enrollPayload = ({ trial, ...t }: EnrollTarget, v: EnrollValues, idemKey: string) => ({
  ...t,
  ...trial,
  idemKey,
  studentName: v.studentName.trim(),
  minor: v.minor,
  guardianName: v.minor ? v.guardianName.trim() : "",
  phone: v.phone,
  note: v.note.trim(),
});

/** Escola fechada pelo horário (null = aberta, ou sem horário informado) */
export const enrollClosedText = (s: { open: boolean; openLabel: string }): string | null =>
  closedByHours(s) ? `A escola está fechada agora${s.openLabel.startsWith("Abre ") ? ` e a${s.openLabel.slice(1)}` : ""}. Pode enviar: a resposta pode vir só quando ela abrir.` : null;
