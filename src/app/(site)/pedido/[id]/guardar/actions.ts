"use server";

import { redirect, RedirectType } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { claimOrder } from "@/lib/claim-order";
import { loginToSaveHref, savedHref } from "./links";

/** Botão "Guardar na minha conta": liga o pedido feito sem conta e volta para a tela dele */
export async function saveOrderToAccount(form: FormData) {
  const id = form.get("id");
  if (typeof id !== "string" || !id || id.length > 40) redirect("/");
  const rawToken = form.get("t");
  const token = typeof rawToken === "string" && rawToken && rawToken.length <= 64 ? rawToken : null;
  const user = await getCurrentUser();
  if (!user) redirect(loginToSaveHref(id, token), RedirectType.replace);
  const r = await claimOrder(id, token, user.id);
  // no lugar da confirmação: o Voltar não cai numa tela que já não serve
  redirect(savedHref(id, token, r.ok), RedirectType.replace);
}
