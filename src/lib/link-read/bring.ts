import "server-only";
import { saveImageBytes } from "@/lib/storage";
import { MAX_UPLOAD_BYTES } from "@/lib/upload-limits";
import { fetchPublic } from "./fetch";

/** Foto pequena ou parada não prende a fila das outras */
const TIMEOUT_MS = 10_000;

/** Baixa a foto da página pela porta segura e guarda uma cópia nossa, regravada; null = não deu (a loja segue sem ela) */
export async function bringPhoto(url: string): Promise<string | null> {
  const got = await fetchPublic(url, { accept: "image/webp,image/jpeg,image/png,image/gif;q=0.8", max: MAX_UPLOAD_BYTES, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if ("code" in got) return null;
  // o tipo vem dos primeiros bytes, e o que não abre como imagem é recusado lá
  return saveImageBytes(got.bytes).catch(() => null);
}
