/**
 * Campos de serviço do formulário de produto (duração e perguntas). O navegador manda
 * o que quiser: aqui tudo é limpo de novo. Campo ausente = não mexe no que está gravado.
 */
import { cleanDuration, parseQuestions, type ServiceQuestion } from "./service-questions";

const QUESTIONS_JSON_MAX = 5_000;

export function readServiceFields(
  fd: FormData,
  service: boolean,
): { durationMin?: number | null; questions?: ServiceQuestion[]; clearStock: boolean } {
  const out: { durationMin?: number | null; questions?: ServiceQuestion[]; clearStock: boolean } = { clearStock: service };
  if (fd.has("durationMin")) out.durationMin = cleanDuration(fd.get("durationMin"));
  if (fd.has("questions")) {
    const raw = fd.get("questions");
    let parsed: unknown = [];
    if (typeof raw === "string" && raw.length <= QUESTIONS_JSON_MAX) {
      try {
        parsed = JSON.parse(raw);
      } catch {
        parsed = [];
      }
    }
    out.questions = parseQuestions(parsed);
  }
  return out;
}
