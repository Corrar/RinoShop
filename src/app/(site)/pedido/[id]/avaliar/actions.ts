"use server";

import { redirect, RedirectType } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { reviewTarget } from "@/lib/ratings";
import { loginHref, parseNota, storeReviewHref, unavailableHref } from "./links";

/** Botão "Guardar na minha conta e avaliar": liga o pedido feito sem conta e abre a avaliação */
export async function claimAndReview(form: FormData) {
  const id = form.get("id");
  if (typeof id !== "string" || !id || id.length > 40) redirect("/");
  const rawToken = form.get("t");
  const token = typeof rawToken === "string" && rawToken && rawToken.length <= 64 ? rawToken : null;
  const nota = parseNota(form.get("nota"));
  const user = await getCurrentUser();
  if (!user) redirect(loginHref(id, token, nota), RedirectType.replace);
  const target = await reviewTarget(id, token, user.id);
  // no lugar da confirmação: um Voltar leva ao pedido, e não a uma tela que já não serve
  redirect(target.ok ? storeReviewHref(target.slug, id, nota) : unavailableHref(id, token), RedirectType.replace);
}
