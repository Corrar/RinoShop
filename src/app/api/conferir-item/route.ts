import { NextResponse } from "next/server";
import { checkItemDraft } from "@/app/painel/produtos/check-actions";
import { getCurrentUser } from "@/lib/auth";
import { sameOrigin } from "@/lib/small-post";

/** mais que isso não é um item do cadastro */
const MAX_BYTES = 200_000;

/**
 * "Antes de salvar" do cadastro: a mesma conferência da ação checkItemDraft, por um pedido comum. As ações do
 * servidor andam em fila no navegador: por elas, uma conferência lenta seguraria o "Salvar". Assim a tela desiste
 * no prazo e salva na hora. Sem `maxDuration`, para dividir a função das outras rotas (limite da Vercel).
 */
export async function POST(request: Request) {
  // outro site não gasta as conferências da loja
  if (!sameOrigin(request)) return NextResponse.json({ error: "Pedido inválido." }, { status: 403 });
  if (!(await getCurrentUser())) return NextResponse.json({ error: "Entre na sua conta." }, { status: 401 });
  const size = Number(request.headers.get("content-length") ?? NaN);
  if (!(size > 0 && size <= MAX_BYTES)) return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  const input = await request.json().catch(() => null);
  if (!input || typeof input !== "object") return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  return NextResponse.json(await checkItemDraft(input), { headers: { "Cache-Control": "no-store" } });
}
