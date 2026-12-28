import "server-only";
import { db } from "./db";
import { customerRow } from "./enrollment-notify";
import { helloName } from "./first-name";
import { parseOffers } from "./lesson-context";
import { reachable } from "./lesson-pilot";
import { lessonDateText, lessonsText, suggestMessage } from "./lesson-text";
import { whatsappLink } from "./utils";

/**
 * O aluno que não tem por onde receber o aviso do app: a escola fala com ele, com a conversa pronta. null = o aviso
 * chega sozinho (lesson-notify.ts), ou não há o que dizer. Sem o link da matrícula: o telefone pode ser de outra pessoa.
 */
export async function silentChat(enrollmentId: string, news: "confirmed" | "moved" | "offers", lessonIds: string[] = []): Promise<string | null> {
  try {
    const e = await customerRow(enrollmentId);
    if (!e || (await reachable([e]))(e)) return null;
    const row = await db.enrollment.findUniqueOrThrow({ where: { id: enrollmentId }, select: { kind: true, guardianName: true, studentName: true, customerPhone: true, courseName: true, offers: true, lessons: { where: { id: { in: lessonIds }, status: "BOOKED" }, orderBy: { slot: "asc" }, select: { slot: true, professionalName: true } } } });
    const name = row.guardianName || row.studentName;
    const say = (text: string) => whatsappLink(row.customerPhone, `${helloName(name)} Aqui é ${e.store.name}. ${text}`);
    const whose = row.guardianName ? ` de ${row.studentName.trim().split(/\s+/)[0]}` : "";
    if (news === "offers") return whatsappLink(row.customerPhone, suggestMessage({ name, storeName: e.store.name, courseName: row.courseName, trial: row.kind === "TRIAL", lessons: parseOffers(row.offers) }));
    if (!row.lessons.length) return null;
    if (news === "moved" && row.lessons.length > 1) return say(`As aulas de ${row.courseName}${whose} mudaram. Agora são ${lessonsText(row.lessons)}.`);
    if (news === "moved") return say(`A aula de ${row.courseName}${whose} mudou. Agora é ${lessonDateText(row.lessons[0])}.`);
    return say(`${row.lessons.length === 1 ? "Aula marcada" : "Aulas marcadas"} em ${row.courseName}${whose}. ${lessonsText(row.lessons)}.`);
  } catch (err) {
    // a aula já está marcada: a conversa pronta é um extra
    console.error("aulas: conversa pronta", enrollmentId, err);
    return null;
  }
}
