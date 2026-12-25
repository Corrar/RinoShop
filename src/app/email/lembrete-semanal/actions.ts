"use server";

import { refresh } from "next/cache";
import { db } from "@/lib/db";
import { validWeeklyEmailToken } from "@/lib/weekly-email";

/** Liga ou desliga o e-mail semanal de uma loja. Sem login: quem autoriza é o código assinado do link. */
export async function setWeeklyEmail(form: FormData): Promise<void> {
  const id = form.get("loja");
  if (validWeeklyEmailToken(id, form.get("t")))
    await db.store.updateMany({ where: { id, deletedAt: null }, data: { weeklyEmail: form.get("ligar") === "1" } });
  refresh();
}
