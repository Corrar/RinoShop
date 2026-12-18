import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { listSavedAddresses } from "@/lib/saved-addresses";

/** Endereços salvos de quem está logado (painel "Onde você está?" e preenchimento em outro aparelho) */
export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers });
  return NextResponse.json({ addresses: await listSavedAddresses(user.id) }, { headers });
}
