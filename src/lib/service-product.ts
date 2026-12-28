/**
 * Campos de serviço do formulário de produto (duração e perguntas). O navegador manda
 * o que quiser: aqui tudo é limpo de novo. Campo ausente = não mexe no que está gravado.
 */
import { cleanDuration, parseQuestions, type ServiceQuestion } from "./service-questions";
import { parseAgenda, type Agenda } from "./service-agenda";
import { parseBooking, type Booking } from "./booking";
import { cleanServiceKind, type ServiceKind } from "./service-kinds";

const QUESTIONS_JSON_MAX = 5_000;
const AGENDA_JSON_MAX = 2_000;
/** 10 profissionais com nome e dias cabem folgado */
const BOOKING_JSON_MAX = 4_000;

/** "Quando o cliente costuma voltar?", em dias (sem escolha = sem aviso) */
export const RETURN_DAYS = [15, 20, 30, 45, 60, 90] as const;

export function cleanReturnDays(v: unknown): number | null {
  const n = typeof v === "string" && v.trim() ? Number(v) : v;
  return (RETURN_DAYS as readonly unknown[]).includes(n) ? (n as number) : null;
}

function json(raw: FormDataEntryValue | null, max: number): unknown {
  if (typeof raw !== "string" || raw.length > max) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function readServiceFields(
  fd: FormData,
  service: boolean,
): { durationMin?: number | null; returnDays?: number | null; questions?: ServiceQuestion[]; clearStock: boolean } {
  const out: ReturnType<typeof readServiceFields> = { clearStock: service };
  if (fd.has("durationMin")) out.durationMin = cleanDuration(fd.get("durationMin"));
  if (fd.has("returnDays")) out.returnDays = cleanReturnDays(fd.get("returnDays"));
  if (fd.has("questions")) {
    out.questions = parseQuestions(json(fd.get("questions"), QUESTIONS_JSON_MAX));
  }
  return out;
}

/** Ramo e agenda do formulário da loja (campo ausente = não mexe) */
export function readStoreServiceFields(fd: FormData): { serviceKind?: ServiceKind | null; serviceAgenda?: Agenda; booking?: Booking } {
  const out: { serviceKind?: ServiceKind | null; serviceAgenda?: Agenda; booking?: Booking } = {};
  if (fd.has("serviceKind")) out.serviceKind = cleanServiceKind(fd.get("serviceKind"));
  if (fd.has("serviceAgenda")) out.serviceAgenda = parseAgenda(json(fd.get("serviceAgenda"), AGENDA_JSON_MAX));
  if (fd.has("booking")) out.booking = parseBooking(json(fd.get("booking"), BOOKING_JSON_MAX));
  return out;
}
