import "server-only";
import { cache } from "react";
import { isCourseWhere } from "@/lib/courses-server";
import { db } from "@/lib/db";
import { countNewEnrollments } from "@/lib/enrollments";

/**
 * Matrículas sem resposta, para a aba e o selo de Pedidos. null = a loja não tem curso nem matrícula, e a aba não
 * aparece. Curso apagado com matrícula guardada continua com a aba: é por ela que a escola chega nos alunos.
 */
export const enrollmentTab = cache(async (storeId: string): Promise<number | null> => {
  const [waiting, course, any] = await Promise.all([
    countNewEnrollments(storeId),
    db.product.findFirst({ where: { storeId, ...isCourseWhere }, select: { id: true } }),
    db.enrollment.findFirst({ where: { storeId }, select: { id: true } }),
  ]);
  return course || any ? waiting : null;
});
