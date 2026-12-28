"use server";

import { redirect } from "next/navigation";
import { RIDER_APP } from "@/components/motoboy-app/shell/app";
import { signOut } from "@/lib/sign-out";

/** Entrou com a conta errada: sai desta e entra com outra, sem passar pelo app do cliente */
export async function switchAccountAction() {
  await signOut();
  redirect(`/entrar?next=${encodeURIComponent(RIDER_APP.start)}`);
}
