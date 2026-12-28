import "server-only";
import { db } from "./db";
import { enrollPanelUrl } from "./enrollment";
import { customerRow, deskEnrollment, tellCustomer, tellDesk } from "./enrollment-notify";
import { parseOffers } from "./lesson-context";
import { countText, parseAvailability } from "./lesson-rules";
import { askText, lessonDateText, lessonsText } from "./lesson-text";
import { sendPushToDesk } from "./push";

/**
 * Avisos das aulas, no jeito de enrollment-notify.ts (não lança; aparelho da matrícula, conta e, por último, e-mail).
 * Para o aluno: "confirmed" (a escola marcou), "moved" (trocou o horário), "offers" (mandou opções).
 * Para a escola: "booked" (o aluno marcou), "movedByStudent", "asked" (disse quando pode), "picked" (escolheu entre as opções).
 */
export type LessonNews = "confirmed" | "moved" | "offers" | "booked" | "movedByStudent" | "asked" | "picked";
/** estes falam de aulas: sem nenhuma (toque repetido), não há o que avisar */
const ABOUT_LESSONS: LessonNews[] = ["confirmed", "moved", "booked", "movedByStudent", "picked"];

export async function notifyLessons(enrollmentId: string, news: LessonNews, lessonIds: string[] = []): Promise<void> {
  try {
    // como estão agora: a aula desmarcada nesse meio-tempo não é anunciada
    const lessons = lessonIds.length
      ? await db.courseLesson.findMany({ where: { id: { in: lessonIds }, enrollmentId, status: "BOOKED" }, orderBy: { slot: "asc" }, select: { id: true, slot: true, professionalName: true } })
      : [];
    if (!lessons.length && ABOUT_LESSONS.includes(news)) return;
    if (news === "confirmed" || news === "moved" || news === "offers") await toStudent(enrollmentId, news, lessons);
    else await toSchool(enrollmentId, news, lessons);
  } catch (err) {
    console.error("aulas: aviso", news, err);
  }
}
type Lesson = { id: string; slot: string; professionalName: string | null };

async function toStudent(id: string, news: "confirmed" | "moved" | "offers", lessons: Lesson[]) {
  const e = await customerRow(id);
  if (!e || (e.status !== "NEW" && e.status !== "CONFIRMED")) return;
  const school = e.store.name;
  const say = e.reply && news !== "moved" ? `\n${e.reply}` : "";
  if (news === "offers") {
    const row = await db.enrollment.findUniqueOrThrow({ where: { id }, select: { offers: true, offersAt: true } });
    const offers = parseOffers(row.offers);
    if (!offers.length) return;
    await tellCustomer(e, {
      title: offers.length === 1 ? `${school} mandou um horário para você` : `${school} mandou ${offers.length} horários: escolha`,
      body: `${e.courseName}\n${offers.map((o) => `• ${lessonDateText(o)}`).join("\n")}${say}`,
      button: offers.length === 1 ? "Ver o horário" : "Escolher o horário",
      key: `horarios-${row.offersAt?.getTime() ?? 0}`,
    });
    return;
  }
  const title = news === "moved" ? `${school} trocou ${lessons.length === 1 ? "o horário da sua aula" : `${lessons.length} aulas suas`}` : `${school} marcou ${lessons.length === 1 ? "sua aula" : `suas ${lessons.length} aulas`}`;
  await tellCustomer(e, { title, body: `${e.courseName}\n${news === "moved" ? "Agora é " : ""}${lessonsText(lessons)}${say}`, button: "Ver minhas aulas", key: `${news}-${lessons.map((l) => `${l.id}${l.slot}`).join("").slice(-60)}` });
}

async function toSchool(id: string, news: "booked" | "movedByStudent" | "asked" | "picked", lessons: Lesson[]) {
  const e = await deskEnrollment(id);
  if (!e || (e.status !== "NEW" && e.status !== "CONFIRMED")) return;
  const first = e.studentName.trim().split(/\s+/)[0] || "O aluno";
  const when = lessonsText(lessons);
  if (news === "asked") {
    const row = await db.enrollment.findUniqueOrThrow({ where: { id }, select: { availability: true, perWeek: true, availabilityNote: true, askedAt: true } });
    if (!row.askedAt) return;
    const can = askText({ ...row, availability: parseAvailability(row.availability) });
    await tellDesk(
      e,
      `pediu-aulas-${row.askedAt.getTime()}`,
      { title: `${first} disse quando pode · ${e.store.name}`, body: `${e.studentName}: ${e.courseName}\n${can}\nToque para ver a sugestão pronta.` },
      { title: "Um aluno espera os horários das aulas", intro: `${first} disse quando pode fazer as aulas de ${e.courseName}. A sugestão já está montada: confira e confirme.`, button: "Ver a sugestão" },
    );
    return;
  }
  if (news === "picked") {
    await tellDesk(
      e,
      `escolheu-${lessons[0].id}`,
      { title: `${first} escolheu ${lessons.length === 1 ? "o horário" : "os horários"} · ${e.store.name}`, body: `${e.studentName}: ${e.courseName}\n${when}` },
      { title: lessons.length === 1 ? "Aula marcada" : `${countText(lessons.length, "aula marcada", "aulas marcadas")}`, intro: `${first} escolheu entre os horários que você mandou para ${e.courseName}. ${when.charAt(0).toUpperCase()}${when.slice(1)}.`, button: "Abrir no painel" },
    );
    return;
  }
  // marcar e trocar pelo app já entra na agenda: só o aviso no aparelho, sem ficar preso na tela
  const title = news === "movedByStudent" ? "Aula trocada" : lessons.length === 1 ? "Aula marcada" : `${lessons.length} aulas marcadas`;
  await sendPushToDesk(e.storeId, { title: `${title} · ${e.store.name}`, body: `${e.studentName}: ${news === "movedByStudent" ? "agora é " : ""}${when}`, url: enrollPanelUrl(id), tag: `aulas-${id}`, quiet: true }, { ttl: 12 * 3600 });
}
