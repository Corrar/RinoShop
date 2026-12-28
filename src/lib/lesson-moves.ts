import "server-only";
import { EnrollError } from "./enrollments";
import type { LessonChoice } from "./lesson-plan";
import { moveLesson } from "./lesson-booking";

export type Moved = { enrollmentId: string; ids: string[] };

/**
 * Troca várias aulas, uma por uma: a que não couber fica como está e não atrapalha as outras. Devolve o que mudou por
 * aluno, para cada um receber um aviso só (o do celular troca o anterior: em separado, sobraria a última aula).
 */
export async function moveTogether(storeId: string, moves: readonly { lessonId: string; to: LessonChoice }[]): Promise<{ done: string[]; moved: Moved[] }> {
  const by = new Map<string, string[]>();
  const done: string[] = [];
  for (const m of moves) {
    try {
      const r = await moveLesson(storeId, m.lessonId, m.to, false);
      if (!r.ok) continue;
      done.push(m.lessonId);
      if (r.ids.length) by.set(r.enrollmentId, [...(by.get(r.enrollmentId) ?? []), ...r.ids]);
    } catch (e) {
      if (!(e instanceof EnrollError)) throw e;
    }
  }
  return { done, moved: [...by].map(([enrollmentId, ids]) => ({ enrollmentId, ids })) };
}
