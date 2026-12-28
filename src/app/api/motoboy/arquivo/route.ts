import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { PDF_MAX_BYTES, saveCourierFile, SEND_KINDS } from "@/lib/courier/files";
import { resendIfDone } from "@/lib/courier/profile";
import type { FailCode } from "@/lib/courier/types";
import { db } from "@/lib/db";
import { clientIp, rateLimit, waitText } from "@/lib/rate-limit";
import { MAX_UPLOAD_BYTES } from "@/lib/upload-limits";

/** a conferência automática do arquivo de quem já está na rede roda depois da resposta, na mesma função, e a do cadastro reenviado também */
export const maxDuration = 300;

/** envios por hora, por conta: sobra para repetir foto tremida */
const FILES_PER_HOUR = 20;

const no = (message: string, status: number) => NextResponse.json({ ok: false, message }, { status, headers: { "Cache-Control": "no-store" } });

/** Só a tela do próprio site. O navegador sempre manda Origin num POST */
function sameOrigin(request: Request) {
  try {
    return new URL(request.headers.get("origin") ?? "").host === request.headers.get("host");
  } catch {
    return false;
  }
}

/**
 * Um documento ou foto do cadastro por vez (campos `kind` e `file`). É rota e não ação do servidor: as ações vão
 * uma de cada vez e aqui cada arquivo mostra o próprio andamento. O cadastro é sempre o de quem está logado.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return no("Envio recusado.", 403);
  const user = await getCurrentUser();
  if (!user) return no("Sua sessão expirou. Entre de novo.", 401);
  if (Number(request.headers.get("content-length") ?? 0) > Math.max(MAX_UPLOAD_BYTES, PDF_MAX_BYTES) + 64 * 1024) return no("Arquivo muito grande. Foto até 4 MB e PDF até 3 MB.", 413);
  const profile = await db.courierProfile.findUnique({ where: { userId: user.id }, select: { id: true } });
  if (!profile) return no("Comece seu cadastro primeiro.", 404);
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return no("Não conseguimos ler o arquivo enviado. Tente de novo.", 400);
  }
  const kind = SEND_KINDS.find((k) => k === form.get("kind"));
  const file = form.get("file");
  if (!kind || !(file instanceof File)) return no("Escolha um arquivo para enviar.", 400);
  const limit = await rateLimit(`courier-file:${user.id}`, FILES_PER_HOUR, 60 * 60);
  if (!limit.ok) return no(`Muitos envios seguidos. Tente de novo ${waitText(limit.retryAfterSec)}.`, 429);

  const r = await saveCourierFile(profile.id, kind, new Uint8Array(await file.arrayBuffer()));
  const status: Partial<Record<FailCode, number>> = { NOT_FOUND: 404, NOT_ALLOWED: 409 };
  if (!r.ok) return no(r.message, (r.code && status[r.code]) ?? 400);
  // era o último arquivo de uma correção: o cadastro volta sozinho. Se não der, o arquivo já está guardado e fica o botão
  const sent = await resendIfDone(profile.id, await clientIp(request.headers), new Date()).catch((e) => {
    console.error("rede de motoboys: reenvio", e instanceof Error ? e.message : "erro");
    return false;
  });
  return NextResponse.json({ ok: true, kind: r.kind, size: r.size, sent }, { headers: { "Cache-Control": "no-store" } });
}
