import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { rateLimit, waitText } from "@/lib/rate-limit";
import { saveUpload, UploadError } from "@/lib/storage";
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_TEXT } from "@/lib/upload-limits";
import { db } from "@/lib/db";
import { isFashion } from "@/lib/variants";

/** fotos que uma loja em análise pode enviar antes da aprovação */
const PENDING_UPLOADS = 8;
/** envios por hora de quem vende veículos ou roupa (as outras lojas têm 60) */
const MANY_UPLOADS = 240;

export async function POST(request: Request) {
  // confere no banco (conta ativa, papel atual, sessão não revogada) — o token sozinho não basta
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sua sessão expirou. Entre de novo." }, { status: 401 });
  if (user.role !== "MERCHANT" && user.role !== "ADMIN")
    return NextResponse.json({ error: "Só lojistas podem enviar imagens." }, { status: 403 });

  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_UPLOAD_BYTES + 64 * 1024)
    return NextResponse.json({ error: `Imagem muito grande (máx. ${MAX_UPLOAD_TEXT}).` }, { status: 413 });

  // garagem: 20 fotos por veículo; roupa: cada foto é uma peça, e chegam muitas no mesmo dia
  const active =
    user.role === "MERCHANT"
      ? await db.store.findMany({ where: { ownerId: user.id, deletedAt: null, status: "ACTIVE" }, select: { sellsVehicles: true, offersServices: true, category: { select: { slug: true } } } })
      : [];
  const many = active.some((s) => s.sellsVehicles || isFashion(s));
  const limit = await rateLimit(`upload:${user.id}`, many ? MANY_UPLOADS : 60, 60 * 60);
  if (!limit.ok)
    return NextResponse.json({ error: `Muitos envios seguidos. Tente de novo ${waitText(limit.retryAfterSec)}.` }, { status: 429 });

  // loja ainda em análise: só algumas fotos (logo e primeiros produtos) até ser aprovada
  if (user.role === "MERCHANT") {
    const store = await db.store.findFirst({
      where: { ownerId: user.id, deletedAt: null },
      orderBy: { createdAt: "asc" },
      select: { id: true, status: true },
    });
    // loja recusada, suspensa ou excluída não guarda mais nada
    if (!store || store.status === "REJECTED" || store.status === "SUSPENDED" || store.status === "DELETED")
      return NextResponse.json({ error: "Sua loja não está ativa no Vitraa. Fale com o suporte." }, { status: 403 });
    if (store.status === "PENDING") {
      const quota = await rateLimit(`upload:pending:${store.id}`, PENDING_UPLOADS, 30 * 24 * 60 * 60);
      if (!quota.ok)
        return NextResponse.json(
          { error: `Sua loja ainda está em análise: dá para enviar até ${PENDING_UPLOADS} fotos antes da aprovação. Assim que ela for aprovada, o envio fica liberado.` },
          { status: 429 },
        );
    }
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Não conseguimos ler o arquivo enviado. Tente de novo." }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Escolha uma imagem para enviar." }, { status: 400 });
  try {
    const url = await saveUpload(file);
    return NextResponse.json({ url });
  } catch (e) {
    if (e instanceof UploadError) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error("upload falhou", e);
    return NextResponse.json({ error: "Não conseguimos salvar a imagem agora. Tente de novo em instantes." }, { status: 500 });
  }
}
