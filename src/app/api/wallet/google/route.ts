import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { walletOpenTo, WalletError } from "@/lib/google-wallet";
import { addCardToGoogleWallet } from "@/lib/google-wallet-sync";
import { rateLimit, waitText } from "@/lib/rate-limit";

/**
 * "Adicionar à Carteira do Google": garante o cartão do cliente no Google e devolve o
 * link de salvar. Só para quem está logado, no cartão de uma loja com programa ligado.
 */
const body = z.object({ storeId: z.string().min(1).max(40) });

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Entre na sua conta para salvar o cartão." }, { status: 401 });
  if (!walletOpenTo(user.role)) return NextResponse.json({ error: "A Carteira do Google ainda não está disponível." }, { status: 503 });

  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });

  const limit = await rateLimit(`wallet:google:${user.id}`, 10, 10 * 60);
  if (!limit.ok)
    return NextResponse.json(
      { error: `Muitas tentativas. Tente de novo ${waitText(limit.retryAfterSec)}.` },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
    );

  try {
    const { url } = await addCardToGoogleWallet(user.id, parsed.data.storeId);
    return NextResponse.json({ url }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof WalletError) return NextResponse.json({ error: e.message }, { status: 409 });
    throw e;
  }
}
