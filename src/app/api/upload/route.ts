import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { rateLimit, waitText } from "@/lib/rate-limit";
import { MAX_UPLOAD_BYTES, saveUpload, UploadError } from "@/lib/storage";

export async function POST(request: Request) {
  // confere no banco (conta ativa, papel atual, sessão não revogada) — o token sozinho não basta
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sua sessão expirou. Entre de novo." }, { status: 401 });
  if (user.role !== "MERCHANT" && user.role !== "ADMIN")
    return NextResponse.json({ error: "Só lojistas podem enviar imagens." }, { status: 403 });

  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_UPLOAD_BYTES + 64 * 1024)
    return NextResponse.json({ error: "Imagem muito grande (máx. 5 MB)." }, { status: 413 });

  const limit = await rateLimit(`upload:${user.id}`, 60, 60 * 60);
  if (!limit.ok)
    return NextResponse.json({ error: `Muitos envios seguidos. Tente de novo ${waitText(limit.retryAfterSec)}.` }, { status: 429 });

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
