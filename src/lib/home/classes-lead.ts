import "server-only";
import { agendaDay, agendaRange, type AgendaDay } from "@/lib/agenda-blocks";
import { nextToday } from "@/lib/agenda-home";
import { fromMinutes, toMinutes } from "@/lib/booking";
import { addDays, weekdayOf } from "@/lib/calendar-grid";
import { CLASS_FORMAT } from "@/lib/class-format";
import { takenSeats } from "@/lib/courses-server";
import { db } from "@/lib/db";
import { enrollPanelUrl } from "@/lib/enrollment";
import { countNewEnrollments } from "@/lib/enrollments";
import { orderPanelUrl } from "@/lib/order-details";
import { minutesNow, slotText } from "@/lib/preferred-slot";
import type { LeadStep } from "./quotes-lead";
import { NO_LEAD, type Cover, type HomeCtx, type Lead } from "./types";

type LessonRow = { key: string; day: string; time: string; title: string; note: string; href: string };

/** Aulas ou matrículas de hoje (grupo classes) */
export type ClassesLeadData = {
  /** as que ainda faltam hoje; sem nenhuma, a próxima dos outros dias */
  lessons: LessonRow[];
  /** false = a de `lessons` é de outro dia */
  today: boolean;
  /** as de hoje que não couberam: abrem ali mesmo */
  more: LessonRow[];
  /** quem espera a escola, do mais antigo; `total` conta todos */
  asks: { id: string; name: string; /** "" = saúde */ what: string; /** já é aluno e quer marcar as aulas */ booking: boolean; minutes: number }[];
  total: number;
  /** vagas para divulgar (0 = nenhuma, ou loja fora do ar) */
  seats: number;
  step: LeadStep | null;
};

const SHOWN = 4;
/** até onde procurar a próxima aula */
const AHEAD = 14;
const DONE = ["COMPLETED", "DONE", "MISSED"];
const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;
export const seatsOpen = (n: number) => many(n, "vaga aberta", "vagas abertas");

/** Números: lessons, enrollments, seats. Mostrou os pedidos de aluno: covers: ["matricula"]; a próxima aula: "next" */
export async function loadClassesLead(ctx: HomeCtx): Promise<Lead<ClassesLeadData>> {
  const { store, now, tz, today, discreet } = ctx;
  const storeId = store.id;
  const ofStudent = { kind: "ENROLL", status: "CONFIRMED" };
  const [day, classes, recess, waiting, total, next] = await Promise.all([
    ctx.day ?? agendaDay(storeId, today, now),
    db.courseClass.findMany({
      where: { storeId, ...CLASS_FORMAT },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      select: { id: true, productId: true, name: true, days: true, start: true, end: true, seats: true, startsOn: true, open: true, product: { select: { name: true, available: true } }, _count: { select: { enrollments: { where: ofStudent } } } },
    }),
    // horário fixo da escola toda só fecha a turma quando tem data para acabar (a regra de openSessions)
    db.agendaWeekly.findMany({ where: { storeId, proId: null, endsOn: { gte: today } }, select: { id: true } }),
    db.enrollment.findMany({
      where: { storeId, OR: [{ status: "NEW" }, { status: "CONFIRMED", askedAt: { not: null } }] },
      orderBy: { createdAt: "asc" },
      take: 3,
      select: { id: true, kind: true, status: true, studentName: true, courseName: true, createdAt: true, askedAt: true },
    }),
    countNewEnrollments(storeId),
    ctx.day && nextToday(storeId, now, tz, ctx.day),
  ]);
  const taken = await takenSeats(db, classes.map((c) => c.id), now);
  const left = (c: (typeof classes)[number]) => (c.open && c.product.available ? Math.max(0, c.seats - (taken.get(c.id) ?? 0)) : 0);
  const seats = classes.reduce((n, c) => n + left(c), 0);

  type Slot = LessonRow & { end: number; over: boolean; /** quem está nela, pelo id na agenda */ ids: string[] };
  /** turmas e aulas marcadas de cada dia, em ordem de hora */
  const lessonsOf = async (days: AgendaDay[]): Promise<Slot[]> => {
    const trials = classes.length
      ? await db.courseLesson.findMany({ where: { storeId, classId: { not: null }, status: { not: "CANCELLED" }, slot: { gte: days[0].day, lt: addDays(days[days.length - 1].day, 1) } }, select: { id: true, classId: true } })
      : [];
    return days.flatMap((d) => {
      const closed = d.blocks.filter((b) => b.proId === null && (!b.fixed || recess.some((w) => b.id.startsWith(`fixo:${w.id}:`))));
      const groups = classes.filter((c) => c.days.includes(weekdayOf(d.day)) && (!c.startsOn || c.startsOn <= d.day) && !closed.some((b) => b.start < c.end && c.start < b.end));
      // pedido novo aparece em quem espera resposta, não como aula
      const booked = d.items.filter((i) => i.status !== "NEW");
      const inside = (id: string) => trials.find((t) => t.id === id)?.classId;
      const rows: Slot[] = groups.flatMap((c) => {
        const mine = booked.filter((i) => inside(i.id) === c.id);
        // turma vazia não tem aula para dar: conta só nas vagas
        if (!c._count.enrollments && !mine.length) return [];
        const note = [!discreet && c.name, c._count.enrollments > 0 && many(c._count.enrollments, "aluno", "alunos"), left(c) > 0 && many(left(c), "vaga", "vagas"), mine.length > 0 && many(mine.length, "experimental", "experimentais")];
        return [{ key: `${c.id}:${d.day}`, day: d.day, time: fromMinutes(c.start), end: c.end, over: false, title: discreet ? c.name : c.product.name, note: note.filter(Boolean).join(" · "), href: `/painel/produtos/${c.productId}#turmas`, ids: mine.map((i) => i.id) }];
      });
      // a experimental de turma que não está na lista (apagada, dia fechado) continua com a linha dela
      for (const i of booked.filter((x) => !groups.some((c) => c.id === inside(x.id))))
        rows.push({
          key: i.id,
          day: d.day,
          time: i.time,
          end: toMinutes(i.time) + i.minutes,
          over: DONE.includes(i.status),
          title: i.name,
          note: discreet ? "" : i.kind === "trial" ? `Experimental de ${i.services}` : i.services,
          href: i.enrollmentId ? enrollPanelUrl(i.enrollmentId) : i.orderId ? orderPanelUrl(i.orderId) : "/painel/agenda",
          ids: [i.id],
        });
      return rows.sort((a, b) => a.time.localeCompare(b.time) || a.title.localeCompare(b.title));
    });
  };

  const all = await lessonsOf([day]);
  const at = minutesNow(now, tz);
  const ahead = all.filter((l) => !l.over && l.end > at);
  const shown = ahead.slice(0, SHOWN);
  const later = ahead.length ? undefined : (await lessonsOf(await agendaRange(storeId, addDays(today, 1), AHEAD, now)))[0];
  const row = ({ key, day: on, time, title, note, href }: Slot): LessonRow => {
    const when = on === today ? (toMinutes(time) <= at ? "Agora" : "") : slotText(`${on}|${time}`, now, { tz });
    return { key, day: on, time, title, note: [when && when.charAt(0).toUpperCase() + when.slice(1), note].filter(Boolean).join(" · "), href };
  };

  const live = store.status === "ACTIVE";
  const quietDay = !shown.length && !later && !waiting.length;
  const step = quietDay ? await nextStep(storeId, live, seats, classes.length > 0) : null;
  const covers: Cover[] = [];
  if (waiting.length) covers.push("matricula");
  if (next?.next && shown.some((l) => l.ids.includes(next.next!.id))) covers.push("next");
  return {
    ...NO_LEAD,
    data:
      quietDay && !step
        ? null
        : {
            lessons: (later ? [later] : shown).map(row),
            today: !later,
            more: ahead.slice(SHOWN).map(row),
            asks: waiting.map((e) => {
              const booking = e.status !== "NEW";
              return {
                id: e.id,
                name: e.studentName,
                what: discreet ? "" : booking ? "Quer marcar as aulas" : `${e.kind === "TRIAL" ? "Aula experimental de" : "Matrícula em"} ${e.courseName}`,
                booking,
                minutes: Math.max(0, Math.floor((now.getTime() - (booking ? e.askedAt! : e.createdAt).getTime()) / 60_000)),
              };
            }),
            total,
            seats: live && !step ? seats : 0,
            step,
          },
    // só pacote de aulas: não há vaga de turma para contar
    cells: { lessons: all.length, enrollments: total, ...(classes.some((c) => c.product.available) ? { seats } : {}) },
    covers,
    pending: total > 0 || ahead.length > 0,
    advice: step !== null,
  };
}

/** Dia vazio: criar a turma que falta, ou levar o link a quem pode virar aluno */
async function nextStep(storeId: string, live: boolean, seats: number, hasClass: boolean): Promise<LeadStep | null> {
  const [bare, course, waiting] = await Promise.all([
    db.product.findFirst({ where: { storeId, available: true, course: { path: ["format"], equals: "CLASS" }, courseClasses: { none: {} } }, orderBy: { sortOrder: "asc" }, select: { id: true } }),
    db.product.findFirst({ where: { storeId, available: true, course: { path: ["format"], equals: "FLEX" } }, select: { id: true } }),
    db.order.findFirst({ where: { storeId, channel: "APP", status: "NEW" }, select: { id: true } }),
  ]);
  // pedido esperando logo abaixo: conselho não passa na frente de trabalho
  if (waiting) return null;
  if (bare && !hasClass) return { title: "Crie a primeira turma", hint: "O aluno vê o horário e as vagas.", href: `/painel/produtos/${bare.id}#turmas` };
  if (!live || (!seats && !course)) return null;
  return { title: seats ? seatsOpen(seats) : "Traga o próximo aluno", hint: "Mande seu link para quem quer estudar.", href: "/painel/divulgar" };
}
