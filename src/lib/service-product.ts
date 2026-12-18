/**
 * Campos de serviço do formulário de produto (duração e perguntas). O navegador manda
 * o que quiser: aqui tudo é limpo de novo. Campo ausente = não mexe no que está gravado.
 */
import { cleanDuration, parseQuestions, type ServiceQuestion } from "./service-questions";
import { parseAgenda, type Agenda } from "./service-agenda";
import { parseBooking, type Booking } from "./booking";
import { cleanServiceKind, serviceSuggestions, type ServiceKind, type ServiceSuggestion } from "./service-kinds";
import { normalize } from "./utils";

const QUESTIONS_JSON_MAX = 5_000;
const AGENDA_JSON_MAX = 2_000;
/** 10 profissionais com nome e dias cabem folgado */
const BOOKING_JSON_MAX = 4_000;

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
): { durationMin?: number | null; questions?: ServiceQuestion[]; clearStock: boolean } {
  const out: { durationMin?: number | null; questions?: ServiceQuestion[]; clearStock: boolean } = { clearStock: service };
  if (fd.has("durationMin")) out.durationMin = cleanDuration(fd.get("durationMin"));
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

/**
 * Serviços sugeridos que a loja escolheu: só nomes do ramo, sem repetir o que ela já
 * tem e sem passar do limite de produtos do plano.
 */
export function pickSuggestions(
  kind: ServiceKind,
  names: readonly string[],
  store: { count: number; max: number | null; existing: readonly string[] },
): ServiceSuggestion[] {
  const have = new Set(store.existing.map((n) => normalize(n)));
  const wanted = new Set(names.map((n) => normalize(n)));
  const room = store.max == null ? Infinity : Math.max(0, store.max - store.count);
  return serviceSuggestions(kind)
    .filter((s) => wanted.has(normalize(s.name)) && !have.has(normalize(s.name)))
    .slice(0, room);
}
