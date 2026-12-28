import type { Metadata } from "next";
import { RiderDeliveries } from "@/components/motoboy-app/deliveries/rider-deliveries";
import { requireRider } from "@/lib/courier/app-access";
import { riderBoard } from "@/lib/courier/app-deliveries";
import { geoapifyKey } from "@/lib/geoapify";
import { pushPublicKey } from "@/lib/push";

export const metadata: Metadata = { title: "Início" };

export default async function RiderDeliveriesPage({ searchParams }: PageProps<"/motoboy/entregas">) {
  const { pedido } = await searchParams;
  const openId = typeof pedido === "string" ? pedido.slice(0, 40) : null;
  // o aviso no celular abre direto no pedido: entrar na conta não pode perder qual era
  const { user, ...rider } = await requireRider(`/motoboy/entregas${openId ? `?pedido=${encodeURIComponent(openId)}` : ""}`);
  const [board, pushKey] = await Promise.all([riderBoard(user.id, new Date(), rider), pushPublicKey()]);
  return <RiderDeliveries board={board} ways={geoapifyKey() !== null} pushKey={pushKey} openId={openId} />;
}
