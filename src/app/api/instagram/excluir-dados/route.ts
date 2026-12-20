import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { instagramAppSecret } from "@/lib/instagram/api";
import { parseSignedRequest } from "@/lib/instagram/meta";
import { forgetInstagramUser } from "@/lib/instagram/sync";
import { siteUrl } from "@/lib/site";

/**
 * Pedido de exclusão de dados vindo da Meta. Apaga na hora (token e posts da conta) e
 * responde no formato que a Meta pede: endereço para acompanhar e código de confirmação.
 */
export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const signed = form?.get("signed_request");
  const data = typeof signed === "string" ? parseSignedRequest(signed, instagramAppSecret()) : null;
  if (!data) return NextResponse.json({ ok: false }, { status: 400, headers: { "Cache-Control": "no-store" } });
  await forgetInstagramUser(data.userId);
  const code = createHash("sha256").update(`ig-delete:${data.userId}:${Date.now()}`).digest("hex").slice(0, 16);
  return NextResponse.json(
    { url: `${siteUrl()}/privacidade?exclusao=${code}#instagram`, confirmation_code: code },
    { headers: { "Cache-Control": "no-store" } },
  );
}
