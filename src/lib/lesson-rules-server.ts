import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { lessonRulesError, parseLessonRules, type LessonRules } from "./lesson-rules";

export async function getLessonRules(storeId: string): Promise<LessonRules> {
  return parseLessonRules((await db.store.findUnique({ where: { id: storeId }, select: { lessonRules: true } }))?.lessonRules);
}

/** Grava as regras inteiras. Número fora da faixa volta como texto para a tela */
export async function saveLessonRules(storeId: string, raw: unknown): Promise<{ ok: true; rules: LessonRules } | { ok: false; message: string }> {
  const message = lessonRulesError(raw);
  if (message) return { ok: false, message };
  const rules = parseLessonRules(raw);
  await db.store.update({ where: { id: storeId }, data: { lessonRules: rules as unknown as Prisma.InputJsonObject } });
  return { ok: true, rules };
}
