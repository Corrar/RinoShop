import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { RIDER_APP } from "@/components/motoboy-app/shell/app";
import { Welcome } from "@/components/motoboy-app/shell/welcome";
import { getCurrentUser } from "@/lib/auth";
import { riderOf } from "@/lib/courier/app-access";
import { network } from "@/lib/courier/gate";

export const metadata: Metadata = { title: "Boas-vindas" };

/** Quem abre o app sem conta, ou com uma conta que não entrega para nenhuma loja nem tem cadastro */
export default async function StartPage() {
  const user = await getCurrentUser();
  const [rider, net] = await Promise.all([user && riderOf(user.id), network()]);
  if (rider && (rider.profile || rider.jobs.length || rider.worked)) redirect(RIDER_APP.start);
  return <Welcome name={user?.name ?? null} signup={net.mode !== "OFF"} />;
}
