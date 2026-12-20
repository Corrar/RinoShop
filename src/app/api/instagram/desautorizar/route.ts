import { NextResponse } from "next/server";
import { instagramAppSecret } from "@/lib/instagram/api";
import { parseSignedRequest } from "@/lib/instagram/meta";
import { forgetInstagramUser } from "@/lib/instagram/sync";

/**
 * Aviso da Meta: a pessoa tirou o acesso do Vitraa nas configurações do Instagram.
 * Apaga o token e os posts que vieram da conta (assinatura conferida com o segredo do app).
 */
export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const signed = form?.get("signed_request");
  const data = typeof signed === "string" ? parseSignedRequest(signed, instagramAppSecret()) : null;
  if (!data) return NextResponse.json({ ok: false }, { status: 400, headers: { "Cache-Control": "no-store" } });
  await forgetInstagramUser(data.userId);
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
