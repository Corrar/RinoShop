import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { courierDeliveries, memberOf } from "@/lib/staff";

/** Entregas do entregador logado, para a lista da tela se atualizar sem refazer a página */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const headers = { "Cache-Control": "private, no-store" };
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers });
  const m = await memberOf(user.id, slug, "COURIER");
  if (!m) return NextResponse.json({ error: "no_access" }, { status: 404, headers });
  return NextResponse.json(await courierDeliveries(m.id, m.store.id), { headers });
}
