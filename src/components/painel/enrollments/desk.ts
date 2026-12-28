import { courseFees, courseMonthly } from "@/components/site/store/course-text";
import { enrollReplyMessage, isLiveEnrollment, samePerson } from "@/lib/enrollment";
import type { BoardEnrollment, StoreLesson } from "@/lib/enrollments";
import type { PlannedLesson } from "@/lib/lesson-plan";
import { availabilityText, type TrialUse } from "@/lib/lesson-rules";
import { parseSlot, slotDay, slotPassed, slotText } from "@/lib/preferred-slot";
import type { StoreZone } from "@/lib/store-zone";
import { date } from "@/lib/format";
import { mobileForms, normalize } from "@/lib/utils";
import { seatsUsed } from "../courses/class-form";

/* Mesa de matrículas da escola: em que aba cada pedido fica, a fila, os alunos por turma e as aulas. Puro. */

export type DeskTab = "novas" | "espera" | "alunos" | "experimentais";
type Placed = Pick<BoardEnrollment, "kind" | "status" | "askedAt" | "offersAt">;

/** O aluno já confirmado disse quando pode e espera a escola (com opções enviadas, quem responde é ele) */
export const asksSchool = (e: Placed) => e.status === "CONFIRMED" && e.askedAt !== null && !(e.offersAt && e.offersAt >= e.askedAt);

/** "Novas" é tudo que espera a escola: matrícula, experimental e quem pediu para marcar as aulas */
export function deskTab(e: Placed): DeskTab | "encerradas" {
  if (!isLiveEnrollment(e.status)) return "encerradas";
  if (e.status === "NEW" || asksSchool(e)) return "novas";
  if (e.status === "WAITLIST") return "espera";
  return e.kind === "TRIAL" ? "experimentais" : "alunos";
}

/** Quem aparece na aba. O aluno que pediu aulas está em "Novas" e continua na turma dele */
export const inTab = (e: Placed, tab: DeskTab | "encerradas") => deskTab(e) === tab || (e.status === "CONFIRMED" && tab === (e.kind === "TRIAL" ? "experimentais" : "alunos"));

/** Aba em que a tela abre. As encerradas ficam embaixo de todas as abas */
export function startTab(list: readonly BoardEnrollment[], openId: string | null): DeskTab {
  const open = openId ? list.find((e) => e.id === openId) : undefined;
  if (open) {
    const tab = deskTab(open);
    return tab !== "encerradas" ? tab : open.kind === "TRIAL" ? "experimentais" : "alunos";
  }
  return (["novas", "alunos", "espera", "experimentais"] as const).find((t) => list.some((e) => deskTab(e) === t)) ?? "novas";
}

/** "R$ 250/mês · Matrícula R$ 50 · Material R$ 180", do dia em que a pessoa pediu */
export const enrollValues = (e: Pick<BoardEnrollment, "kind" | "monthly" | "enrollFee" | "material" | "lessons">) =>
  e.kind === "TRIAL" ? ((e.lessons?.trial?.total ?? 1) > 1 ? `${e.lessons!.trial!.total} aulas grátis` : "Aula grátis") : [courseMonthly(e.monthly ?? 0), courseFees(e)].filter(Boolean).join(" · ");

/** Lugar de cada pessoa na fila da turma dela, por ordem de chegada; quem deixou a vez passar vem depois dos outros */
export function queuePlaces(list: readonly BoardEnrollment[]): Map<string, number> {
  const count = new Map<string, number>();
  const out = new Map<string, number>();
  for (const e of list.filter((x) => x.status === "WAITLIST").sort((a, b) => Number(Boolean(a.holdMissedAt)) - Number(Boolean(b.holdMissedAt)) || a.createdAt.localeCompare(b.createdAt))) {
    const key = e.classId ?? e.productId ?? "";
    count.set(key, (count.get(key) ?? 0) + 1);
    out.set(e.id, count.get(key)!);
  }
  return out;
}

/** Turma como está agora, com o curso dela */
export type DeskClass = { id: string; productId: string; course: string; name: string; when: string; teacher: string; seats: number; taken: number; /** as que um pedido novo pode pegar: a guardada e a de quem espera não contam */ seatsLeft: number; open: boolean };
export type StudentGroup = { key: string; title: string; when: string; /** "2 de 6 vagas" ("" = não é turma) */ seats: string; items: BoardEnrollment[] };
/**
 * Alunos por turma, em ordem de nome. O grupo é a turma, não o texto do pedido: mudou o horário, os alunos dela
 * continuam juntos, com o horário de agora. `q` procura no nome, no responsável e no telefone
 */
export function studentGroups(list: readonly BoardEnrollment[], q: string, classes: readonly DeskClass[] = []): StudentGroup[] {
  const nq = normalize(q.trim());
  const digits = q.replace(/\D/g, "");
  const groups = new Map<string, StudentGroup>();
  for (const e of list) {
    if (nq && !normalize(`${e.studentName} ${e.guardianName}`).includes(nq) && !(digits.length >= 4 && e.customerPhone.includes(digits))) continue;
    const c = classes.find((x) => x.id === e.classId);
    const key = c?.id ?? `${e.courseName}|${e.classText}`;
    const g = groups.get(key) ?? { key, title: c?.course ?? e.courseName, when: c ? [c.name, c.when, c.teacher].filter(Boolean).join(" · ") : e.classText, seats: c ? seatsUsed(c) : "", items: [] };
    g.items.push(e);
    groups.set(key, g);
  }
  const by = (a: string, b: string) => a.localeCompare(b, "pt-BR");
  for (const g of groups.values()) g.items.sort((a, b) => by(a.studentName, b.studentName));
  return [...groups.values()].sort((a, b) => by(a.title, b.title) || by(a.when, b.when));
}

/* ------------------------------ aulas que se organizam sozinhas ------------------------------ */

/** Abre com a sugestão pronta: pedido novo sem aula marcada, ou aluno que disse quando pode e espera a escola */
export const needsPlan = (e: Pick<BoardEnrollment, "kind" | "status" | "askedAt" | "lessons">) =>
  (e.lessons?.toBook ?? 0) > 0 && (e.status === "NEW" ? e.kind === "TRIAL" && !e.lessons!.trial?.booked : e.status === "CONFIRMED" && e.askedAt !== null);

/** "2 de 6 aulas" */
export const trialText = (t: Pick<TrialUse, "done" | "total">) => `${t.done} de ${t.total} ${t.total === 1 ? "aula" : "aulas"}`;
/** Usou todas as experimentais, ou o prazo acabou: hora de convidar para a matrícula */
export const trialOver = (e: Pick<BoardEnrollment, "kind" | "status" | "lessons">) => e.kind === "TRIAL" && e.status === "CONFIRMED" && !!e.lessons?.trial && !e.lessons.toBook && !e.lessons.trial.booked;

/** Já pediu a matrícula deste curso: não precisa de outro convite (a mesma conta de trial-ended.ts) */
export const alreadyEnrolling = (e: Pick<BoardEnrollment, "productId" | "customerPhone" | "studentName">, list: readonly BoardEnrollment[]) =>
  list.some((x) => x.kind === "ENROLL" && isLiveEnrollment(x.status) && x.productId === e.productId && [e.customerPhone, ...mobileForms(e.customerPhone)].includes(x.customerPhone) && samePerson(x.studentName, e.studentName));

/** "Ter e qui à noite · 2 por semana" ("" = não disse) */
export const wishText = (e: Pick<BoardEnrollment, "availability" | "perWeek">) => [e.availability.length > 0 && availabilityText(e.availability), e.perWeek && `${e.perWeek} por semana`].filter(Boolean).join(" · ");

export const confirmText = (n: number, of: number, trial = true) => (n < of && !trial ? `Confirmar ${n === 1 ? "1 aula" : `${n} aulas`}` : n < of ? `Confirmar ${n} de ${of}` : n === 1 ? "Confirmar a aula" : `Confirmar as ${n}`);

/** Troca uma aula da sugestão (null no lugar da antiga = soma; null na nova = tira), sem repetir horário */
export const replaceChoice = (list: readonly PlannedLesson[], old: string | null, next: PlannedLesson | null): PlannedLesson[] =>
  [...list.filter((l) => l.slot !== old && l.slot !== next?.slot), ...(next ? [next] : [])].sort((a, b) => a.slot.localeCompare(b.slot));

/** O horário livre mais perto de `slot`, no mesmo dia ou no mais próximo (null = nenhum) */
export function nearestTime(days: readonly { day: string; times: readonly string[] }[], slot: string): string | null {
  const minutes = (s: string) => Date.parse(`${s.replace("|", "T")}:00Z`) / 60_000;
  const all = days.flatMap((d) => d.times.map((t) => `${d.day}|${t}`));
  return all.reduce<string | null>((best, s) => (best && Math.abs(minutes(best) - minutes(slot)) <= Math.abs(minutes(s) - minutes(slot)) ? best : s), null);
}

/** "Vaga guardada até amanhã, 19:00" ("" = não há, ou já passou) */
export function holdText(until: string | null, now: number, tz: StoreZone): string {
  const at = until ? Date.parse(until) : 0;
  if (at <= now) return "";
  const day = date(until!, { year: "numeric", month: "2-digit", day: "2-digit", timeZone: tz }).split("/").reverse().join("-");
  const time = date(until!, { hour: "2-digit", minute: "2-digit", timeZone: tz });
  const near = [0, 1].findIndex((n) => slotDay(new Date(now), n, tz) === day);
  return `Vaga guardada até ${near < 0 ? shortDay(day) : ["hoje", "amanhã"][near]}, ${time}`;
}

const WD = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
/** "ter 05/01" */
export const shortDay = (day: string) => `${WD[new Date(`${day}T12:00:00Z`).getUTCDay()]} ${day.slice(8, 10)}/${day.slice(5, 7)}`;
/** "ter 05/01, 19:00" */
export const shortSlot = (slot: string) => `${shortDay(slot.slice(0, 10))}, ${slot.slice(11)}`;

/** Conversa pronta depois da última experimental, com as turmas que ainda têm vaga */
export function endedMessage(e: Pick<BoardEnrollment, "studentName" | "guardianName" | "courseName">, o: { storeName: string; link: string; classes: readonly string[] }): string {
  const first = (s: string) => s.split(/\s+/)[0];
  const who = e.guardianName ? `${first(e.studentName)} fez as aulas experimentais` : "Você fez as aulas experimentais";
  return [`Oi, ${first(e.guardianName || e.studentName)}! Aqui é ${o.storeName}. ${who} de ${e.courseName}. O que achou? Vamos fazer a matrícula?`, o.classes.length ? `Turmas com vaga:\n${o.classes.map((c) => `• ${c}`).join("\n")}` : "", o.link].filter(Boolean).join("\n\n");
}

/** A aula já começou? Só então dá para dizer se a pessoa veio (a mesma regra do servidor) */
export function lessonStarted(l: Pick<StoreLesson, "slot">, now: Date, tz: StoreZone): boolean {
  const s = parseSlot(l.slot);
  return s !== null && slotPassed(s, now, tz);
}
/** O que falta marcar (da mais antiga) e o que vem pela frente */
export function splitLessons(lessons: readonly StoreLesson[], now: Date, tz: StoreZone): { toMark: StoreLesson[]; next: StoreLesson[] } {
  const booked = lessons.filter((l) => l.status === "BOOKED").sort((a, b) => a.slot.localeCompare(b.slot));
  return { toMark: booked.filter((l) => lessonStarted(l, now, tz)), next: booked.filter((l) => !lessonStarted(l, now, tz)) };
}

/** Escola chama no WhatsApp. Sem link: o do aluno abre a matrícula, e o telefone pode ser de outra pessoa */
export function enrollWhatsapp(e: BoardEnrollment, { storeName, origin, now, tz }: { storeName: string; origin: string; now: Date; tz: StoreZone }): string {
  const customerName = e.guardianName || e.studentName;
  // sem resposta ainda: "Esperando a escola" não diz nada a quem lê
  if (e.status === "NEW" || e.status === "WAITLIST")
    return `Oi, ${customerName.split(/\s+/)[0]}! Aqui é ${storeName}. É sobre ${e.kind === "TRIAL" ? "a aula experimental" : e.status === "WAITLIST" ? "a lista de espera" : "a matrícula"} de ${e.studentName} em ${e.courseName}.`;
  const next = e.kind === "TRIAL" && e.lessons?.next;
  return enrollReplyMessage({ ...e, storeName, origin, customerName, slotText: next ? slotText(next, now, { tz }) : "" });
}

// espaço e hífen que não quebram: o número fica inteiro na mesma linha
export const phoneText = (p: string) => p.replace(/^(\d{2})(\d{4,5})(\d{4})$/, "($1)\u00a0$2\u2011$3");
