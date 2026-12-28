import { fromMinutes } from "./booking";
import { minutesNow, SLOT_DAYS_AHEAD, slotDay } from "./preferred-slot";
import { DEFAULT_ZONE, type StoreZone } from "./store-zone";

/**
 * Curso com mensalidade (escola de idiomas, música, dança, reforço). Mora no produto: `Product.price` é o
 * valor por mês e `Product.course` guarda o resto. Não vai para a sacola: o aluno pede a matrícula ou a aula
 * experimental, e a escola cobra direto dele.
 */
export type Course = {
  /** CLASS = turmas com dia e hora; FLEX = o aluno marca as aulas do pacote */
  format: "CLASS" | "FLEX";
  /** centavos, cobrados uma vez (null = não tem) */
  enrollFee: number | null;
  material: number | null;
  /** duração do curso em meses (null = sem prazo) */
  months: number | null;
  /** aceita aula experimental grátis */
  trial: boolean;
  /** aulas grátis por aluno, uma vez por curso */
  trialLessons: number;
  /** prazo para usar, em dias desde a primeira aula (null = sem prazo) */
  trialDays: (typeof TRIAL_DAYS)[number] | null;
  /** a falta gasta uma aula grátis; false = ela volta para o aluno */
  trialMissCounts: boolean;
  /** curso em turmas: a experimental é dentro da turma. false (sempre no flexível) = individual, com o professor */
  trialInClass: boolean;
  /** quem marca as aulas individuais: o aluno, nos horários livres, ou a escola, depois de o aluno dizer quando pode */
  whoBooks: WhoBooks;
  /** duração de uma aula marcada na agenda (experimental e pacote flexível) */
  lessonMin: number;
  /** pacote flexível: aulas por mês (null nas turmas) */
  lessonsMonth: number | null;
};

export type WhoBooks = "STUDENT" | "SCHOOL";
export const TRIAL_DAYS = [7, 15, 30, 60] as const;
export const MAX_TRIAL_LESSONS = 12;
export const LESSON_MINUTES = [30, 45, 60, 90, 120] as const;
export const MAX_MONTHS = 120;
export const MAX_LESSONS_MONTH = 31;
export const MAX_SEATS = 200;
const MAX_FEE = 10_000_00;

const int = (v: unknown, min: number, max: number): number | null => (typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null);

export function parseCourse(v: unknown): Course | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  if (o.format !== "CLASS" && o.format !== "FLEX") return null;
  return {
    format: o.format,
    enrollFee: int(o.enrollFee, 1, MAX_FEE),
    material: int(o.material, 1, MAX_FEE),
    months: int(o.months, 1, MAX_MONTHS),
    trial: o.trial === true,
    trialLessons: int(o.trialLessons, 1, MAX_TRIAL_LESSONS) ?? 1,
    trialDays: o.trialDays === null ? null : (TRIAL_DAYS as readonly unknown[]).includes(o.trialDays) ? (o.trialDays as Course["trialDays"]) : 30,
    trialMissCounts: o.trialMissCounts !== false,
    trialInClass: o.format === "CLASS" && o.trialInClass !== false,
    whoBooks: o.whoBooks === "STUDENT" ? "STUDENT" : "SCHOOL",
    lessonMin: (LESSON_MINUTES as readonly unknown[]).includes(o.lessonMin) ? (o.lessonMin as number) : 60,
    lessonsMonth: o.format === "FLEX" ? (int(o.lessonsMonth, 1, MAX_LESSONS_MONTH) ?? 4) : null,
  };
}

export type ClassTime = { days: number[]; start: number; end: number };

const SHORT = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const LONG = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/** "Ter e qui, 19:00 às 20:30" */
export function classWhen(c: ClassTime): string {
  // a semana começa na segunda
  const days = [...c.days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  const names = days.length === 1 ? [LONG[days[0]]] : days.map((d) => SHORT[d]);
  const text = names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names.at(-1)}` : (names[0] ?? "");
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}, ${fromMinutes(c.start)} às ${fromMinutes(c.end)}`;
}

/** Só diz o número quando está acabando */
export function seatsText(left: number): string {
  if (left <= 0) return "Turma cheia";
  if (left === 1) return "Última vaga";
  return left <= 5 ? `Restam ${left} vagas` : "Vagas abertas";
}

/** aluno menor de 18, na matrícula e na experimental */
export const ageRuleText = "Menor de 18 anos: quem faz o pedido é o responsável.";

/** Próximas aulas da turma, para a experimental: "AAAA-MM-DD|HH:MM", sem as que já começaram hoje */
export function courseSessions(c: ClassTime & { startsOn: string | null }, now = new Date(), tz: StoreZone = DEFAULT_ZONE, daysAhead = SLOT_DAYS_AHEAD): string[] {
  const out: string[] = [];
  for (let i = 0; i < daysAhead; i++) {
    const day = slotDay(now, i, tz);
    if (c.startsOn && day < c.startsOn) continue;
    if (!c.days.includes(new Date(`${day}T12:00:00Z`).getUTCDay())) continue;
    if (i === 0 && c.start <= minutesNow(now, tz)) continue;
    out.push(`${day}|${fromMinutes(c.start)}`);
  }
  return out;
}
