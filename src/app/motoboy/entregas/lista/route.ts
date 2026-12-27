import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { riderBoard } from "@/lib/courier/app-deliveries";

/** As entregas de quem está logado, para a tela se atualizar sem refazer a página */
export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers });
  return NextResponse.json(await riderBoard(user.id, new Date()), { headers });
}
