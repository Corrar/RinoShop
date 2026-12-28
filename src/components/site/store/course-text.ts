import { seatsText, type Course } from "@/lib/course";
import type { ClassView, StoreCourse } from "@/lib/courses-server";
import { money } from "@/lib/format";

/* Curso na vitrine: textos do cartão e da ficha. Puro, sem tela. O app só mostra os valores: quem cobra é a escola. */

const short = (cents: number) => money(cents).replace(/,00$/, "");

/** "R$ 250/mês". Sem valor cadastrado não é curso grátis: a escola diz quanto é */
export const courseMonthly = (price: number): string => (price > 0 ? `${short(price)}/mês` : "Mensalidade a combinar");

/** "Matrícula R$ 50 · Material R$ 180" ("" = não cobra) */
export const courseFees = (c: Pick<Course, "enrollFee" | "material">): string =>
  [c.enrollFee && `Matrícula\u00a0${short(c.enrollFee)}`, c.material && `Material\u00a0${short(c.material)}`].filter(Boolean).join(" · ");

/** Turmas que recebem matrícula */
export const openClasses = (c: StoreCourse): ClassView[] => c.classes.filter((k) => k.open);

/** até aqui o cartão diz quantas vagas restam (o mesmo corte de seatsText) */
const FEW = 5;

/** Vagas do curso inteiro, só quando estão acabando (null = nada a dizer) */
export function courseSeats(c: StoreCourse): { text: string; full: boolean } | null {
  const open = c.course.format === "CLASS" ? openClasses(c) : [];
  if (!open.length) return null;
  const left = open.reduce((n, k) => n + Math.max(0, k.seatsLeft), 0);
  if (left > FEW) return null;
  return { text: left === 0 && open.length > 1 ? "Turmas cheias" : seatsText(left), full: left === 0 };
}

/** Cada valor na sua linha, dizendo quando se paga */
export function courseRows(price: number, c: Pick<Course, "enrollFee" | "material" | "months">): { label: string; value: string; note?: string }[] {
  return [
    price > 0 ? { label: "Mensalidade", value: short(price), note: "por mês" } : { label: "Mensalidade", value: "A combinar" },
    ...(c.enrollFee ? [{ label: "Matrícula", value: short(c.enrollFee), note: "uma vez" }] : []),
    ...(c.material ? [{ label: "Material", value: short(c.material), note: "uma vez" }] : []),
    ...(c.months ? [{ label: "Duração do curso", value: c.months === 1 ? "1 mês" : `${c.months} meses` }] : []),
  ];
}

export function lessonTime(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return `${m} minutos`;
  return `${h === 1 ? "1 hora" : `${h} horas`}${m === 30 ? " e meia" : m ? ` e ${m} minutos` : ""}`;
}

/** "8 aulas de 1 hora por mês, nos horários que você escolher" (null = curso de turmas) */
export function flexText(c: Course): string | null {
  if (c.format !== "FLEX" || !c.lessonsMonth) return null;
  const one = c.lessonsMonth === 1;
  return `${one ? "1 aula" : `${c.lessonsMonth} aulas`} de ${lessonTime(c.lessonMin)} por mês, ${one ? "no horário" : "nos horários"} que você escolher`;
}

/** "Começa em 08/02", só enquanto não começou. `today` no relógio da escola */
export const classStarts = (startsOn: string | null, today: string): string | null => (startsOn && startsOn > today ? `Começa em ${startsOn.slice(8)}/${startsOn.slice(5, 7)}` : null);

export const isFull = (k: ClassView | null): boolean => k !== null && k.seatsLeft <= 0;
export const enrollLabel = (k: ClassView | null): string => (isFull(k) ? "Entrar na lista de espera" : "Quero me matricular");

/** Dentro da turma, a experimental precisa de lugar: turma cheia não recebe. A individual é com o professor, sem depender dela */
export const trialOffered = (c: StoreCourse): boolean => c.course.trial && (c.course.format === "FLEX" || !c.course.trialInClass || openClasses(c).some((k) => k.seatsLeft > 0));

export const trialLabel = (n: number): string => (n === 1 ? "Aula experimental grátis" : `${n} aulas experimentais grátis`);
/** "6 aulas grátis", onde o espaço é curto */
export const trialCount = (n: number): string => (n === 1 ? "1 aula grátis" : `${n} aulas grátis`);

/** Como são as experimentais: tempo, prazo e quem marca */
export function trialHint(c: Pick<Course, "trialLessons" | "trialDays" | "trialInClass" | "lessonMin" | "whoBooks">): string {
  const many = c.trialLessons > 1;
  const until = many && c.trialDays ? `, em até ${c.trialDays} dias` : "";
  if (c.trialInClass) return `Dentro da turma${until}.`;
  const who = c.whoBooks === "SCHOOL" ? "Você diz quando pode e a escola marca." : `Você escolhe ${many ? "os horários" : "o horário"}.`;
  return `${lessonTime(c.lessonMin)}${many ? " cada" : ""}${until}. ${who}`;
}

/** Curso de turmas sem nenhuma para entrar (null = dá para pedir) */
export function noClassText(c: StoreCourse): string | null {
  if (c.course.format === "FLEX" || openClasses(c).length) return null;
  return c.classes.length ? "Nenhuma turma recebe matrícula agora." : "A escola ainda não abriu turmas deste curso.";
}

export const courseShareText = (name: string, price: number, storeName: string): string => `${name}${price > 0 ? ` por ${courseMonthly(price)}` : ""} · ${storeName}, no Vitraa`;

/** Curso não vai para a sacola: sem o "+" no cartão */
export const isCourseItem = (p: { course?: StoreCourse | null }): boolean => Boolean(p.course);
/** Nada desta loja vai para a sacola (sem produtos, ou só cursos) */
export const bagless = (products: readonly { course?: StoreCourse | null }[]): boolean => products.every(isCourseItem);
