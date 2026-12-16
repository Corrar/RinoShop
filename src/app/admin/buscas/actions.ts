"use server";

import { z } from "zod";
import { revalidatePath } from "@/lib/public-cache";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { normalize } from "@/lib/utils";
import type { ActionState } from "@/components/admin/action-state";
import { fail, formObject, invalid, ok } from "../_lib/action-utils";

const termSchema = z.object({ term: z.string().trim().min(1, "Termo vazio.").max(120) });

function readTerm(fd: FormData) {
  const p = termSchema.safeParse(formObject(fd));
  if (!p.success) return { error: invalid(p.error), term: "" };
  const term = normalize(p.data.term);
  if (!term) return { error: fail("Termo inválido."), term: "" };
  return { error: null, term };
}

/** Tira o termo das "buscas populares" do app (o registro das buscas continua para os insights) */
export async function hideSearchTerm(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const { error, term } = readTerm(fd);
  if (error) return error;
  await db.hiddenSearchTerm.upsert({ where: { normalized: term }, create: { normalized: term }, update: {} });
  // limpa o cache público junto: o índice da busca é refeito sem o termo
  revalidatePath("/admin/buscas");
  return ok(`“${term}” não aparece mais nas buscas populares.`);
}

export async function showSearchTerm(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const { error, term } = readTerm(fd);
  if (error) return error;
  await db.hiddenSearchTerm.deleteMany({ where: { normalized: term } });
  revalidatePath("/admin/buscas");
  return ok(`“${term}” pode voltar às buscas populares.`);
}
