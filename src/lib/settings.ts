import "server-only";
import { cache } from "react";
import { db } from "./db";

/** Configurações globais: só lê (a linha é criada uma única vez, na primeira chamada). */
export const getSettings = cache(async () => {
  const found = await db.settings.findUnique({ where: { id: "global" } });
  if (found) return found;
  return db.settings.upsert({ where: { id: "global" }, update: {}, create: { id: "global" } });
});
