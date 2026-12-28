import "server-only";
import { panelClasses, storeCourses, type PanelClass } from "@/lib/courses-server";
import { db } from "@/lib/db";
import { listEnrollments, listStoreLessons } from "@/lib/enrollments";
import type { StoreZone } from "@/lib/store-zone";

/** Turma com o curso dela */
export type SchoolClass = PanelClass & { productId: string; course: string };

/** As turmas da escola como estão agora, com vagas e professor */
export async function schoolClasses(storeId: string): Promise<{ classes: SchoolClass[]; courses: number }> {
  const courses = Object.entries(await storeCourses(storeId));
  const ids = courses.filter(([, c]) => c.classes.length).map(([id]) => id);
  const [names, lists] = await Promise.all([db.product.findMany({ where: { storeId, id: { in: ids } }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }), Promise.all(ids.map((id) => panelClasses(storeId, id)))]);
  return { courses: courses.length, classes: names.flatMap((p) => lists[ids.indexOf(p.id)].map((c) => ({ ...c, productId: p.id, course: p.name }))) };
}

/** O que a tela Matrículas mostra, igual para o dono e para o atendente */
export async function enrollmentBoard(storeId: string, tz: StoreZone) {
  const [enrollments, lessons, { classes, courses }] = await Promise.all([listEnrollments(storeId), listStoreLessons(storeId, tz), schoolClasses(storeId)]);
  return { enrollments, lessons, classes, hasCourse: courses > 0 };
}
