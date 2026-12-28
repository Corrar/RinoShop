import { NextResponse } from "next/server";
import { deskOfOrder } from "@/lib/staff";
import { readTrack } from "@/lib/track";

/** Onde está a entrega do pedido aberto na tela da loja: a posição anda sem mudar a versão do quadro */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const headers = { "Cache-Control": "private, no-store" };
  const desk = await deskOfOrder(id);
  if (!desk) return NextResponse.json({ error: "not_found" }, { status: 404, headers });
  return NextResponse.json({ track: await readTrack(desk.storeId, id), now: new Date().toISOString() }, { headers });
}
