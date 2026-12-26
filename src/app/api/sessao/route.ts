import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";

/** De quem é a sessão deste aparelho agora (null = ninguém): a página aberta confere se ainda é a da pessoa */
export async function GET() {
  const user = await getCurrentUser();
  return NextResponse.json({ account: user?.id ?? null }, { headers: { "Cache-Control": "private, no-store" } });
}
