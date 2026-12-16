import type { CropKind, FrameHint } from "@/lib/image-crop";
import type { FrameInput } from "./agent";

/** peças trocáveis da rota (nos testes, falsas) */
export type FrameDeps = {
  enabled: () => boolean;
  /** conta um pedido; false = acima do limite */
  limit: (userId: string) => Promise<boolean>;
  ask: (input: FrameInput) => Promise<FrameHint | null>;
};

const KINDS: readonly CropKind[] = ["square", "wide", "banner"];
/** a imagem já vem reduzida a 1024 px pelo navegador: 1,5 MB em base64 sobra */
const MAX_DATA = 2_000_000;
const DATA_URL = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/;

type Result = { status: number; json: { hint: FrameHint | null } | { error: string } };

/**
 * Pedido de dica de enquadramento. Sem IA (desligada, sem limite, falha) responde 200 sem dica:
 * o navegador segue com a versão que mostra a imagem inteira, sem mensagem de erro.
 */
export async function handleFrameRequest(user: { id: string; role: string } | null, body: unknown, deps: FrameDeps): Promise<Result> {
  if (!user) return { status: 401, json: { error: "Sua sessão expirou. Entre de novo." } };
  if (user.role !== "MERCHANT" && user.role !== "ADMIN") return { status: 403, json: { error: "Só lojistas podem enviar imagens." } };

  const b = (body ?? {}) as { kind?: unknown; image?: unknown };
  const kind = KINDS.find((k) => k === b.kind);
  const m = typeof b.image === "string" && b.image.length <= MAX_DATA ? DATA_URL.exec(b.image) : null;
  if (!kind || !m) return { status: 400, json: { error: "Imagem inválida." } };

  if (!deps.enabled() || !(await deps.limit(user.id))) return { status: 200, json: { hint: null } };
  const hint = await deps.ask({ data: m[2], mediaType: m[1] as FrameInput["mediaType"], kind });
  return { status: 200, json: { hint } };
}
