"use server";

import { after } from "next/server";
import { z } from "zod";
import { classClash } from "@/lib/agenda-clash";
import type { AgendaItem } from "@/lib/agenda-blocks";
import { requireMerchant } from "@/lib/auth";
import { CourseError, panelClasses, removeClass, reorderClasses, saveClass, type ClassField, type ClassInput, type PanelClass } from "@/lib/courses-server";
import { classTimeChanged, lessonsBooked, seatFreed, type ClassNotice } from "@/lib/lesson-pilot";
import { revalidatePath } from "@/lib/public-cache";

/**
 * Turmas de um curso: só o dono da loja. `classes` = a lista como ficou, para a tela trocar sem recarregar.
 * `notices` = a turma mudou de dia, hora ou começo, e estes alunos não têm aviso ligado: a escola fala com cada um.
 * `conflicts` e `also` = o que o professor já tem nesse horário (agenda-clash.ts)
 */
export type ClassResult = { ok: boolean; message: string; field?: ClassField; classes?: PanelClass[]; notices?: ClassNotice[]; conflicts?: AgendaItem[]; also?: string | null };

const id = z.string().min(1).max(40);
const INVALID: ClassResult = { ok: false, message: "Turma inválida. Atualize a página." };

async function run(productId: unknown, fn: (storeId: string, productId: string) => Promise<string | Pick<ClassResult, "message" | "notices" | "conflicts" | "also">>): Promise<ClassResult> {
  const { store } = await requireMerchant();
  const p = id.safeParse(productId);
  if (!p.success) return INVALID;
  let done: Awaited<ReturnType<typeof fn>>;
  try {
    done = await fn(store.id, p.data);
  } catch (e) {
    if (e instanceof CourseError) return { ok: false, message: e.message, ...(e.field ? { field: e.field } : {}) };
    throw e;
  }
  revalidatePath("/painel/produtos");
  revalidatePath("/painel/pedidos/matriculas");
  revalidatePath(`/loja/${store.slug}`);
  return { ok: true, ...(typeof done === "string" ? { message: done } : done), classes: await panelClasses(store.id, p.data) };
}

const NOBODY = { told: 0, notices: [] as ClassNotice[] };
const failed = (e: unknown) => {
  console.error("turma mudou: avisos", e);
  return NOBODY;
};

const clashFailed = (e: unknown) => (console.error("turma: choque de horário", e), {});

/** Cria (sem `id`) ou altera uma turma. `start` e `end` em minutos do dia ou "HH:MM" */
export async function saveClassAction(productId: string, raw: ClassInput): Promise<ClassResult> {
  return run(productId, async (storeId, product) => {
    const { id: classId, before, moved, placed } = await saveClass(storeId, product, raw);
    // mais vagas, ou a turma abriu de novo: a fila anda
    after(async () => {
      await seatFreed(classId);
      await lessonsBooked(moved);
    });
    // a turma já está salva: um aviso que falha não pode dizer o contrário
    const { told, notices } = before ? await classTimeChanged(classId, before).catch(failed) : NOBODY;
    const clash = placed ? await classClash(storeId, classId).catch(clashFailed) : {};
    return { ...clash, message: told ? `Turma salva. ${told === 1 ? "1 aluno avisado." : `${told} alunos avisados.`}` : "Turma salva.", notices };
  });
}

/** Apaga, ou só fecha se a turma tem matrículas (a mensagem diz qual dos dois) */
export async function removeClassAction(productId: string, classId: string): Promise<ClassResult> {
  const c = id.safeParse(classId);
  if (!c.success) return INVALID;
  return run(productId, async (storeId) => (await removeClass(storeId, c.data)).message);
}

export async function reorderClassesAction(productId: string, ids: string[]): Promise<ClassResult> {
  const list = z.array(id).max(100).safeParse(ids);
  if (!list.success) return INVALID;
  return run(productId, async (storeId, product) => {
    await reorderClasses(storeId, product, list.data);
    return "Ordem salva.";
  });
}
