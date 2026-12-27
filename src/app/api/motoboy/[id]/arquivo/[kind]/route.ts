import { CourierFileKind } from "@prisma/client";
import { getCurrentUser } from "@/lib/auth";
import { readCourierFile } from "@/lib/courier/files";

/**
 * Documento ou foto do motoboy. As regras de quem vê estão em readCourierFile; fora delas responde 404, sem dizer
 * que o arquivo existe. Nunca fica guardado em cache, e PDF só desce como anexo.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string; kind: string }> }) {
  const { id, kind } = await params;
  const user = await getCurrentUser();
  const known = Object.values(CourierFileKind).find((k) => k === kind);
  const file = user && known ? await readCourierFile(id, known, user, new Date()) : null;
  const common = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow", "X-Content-Type-Options": "nosniff" };
  if (!file || !known) return new Response("Not found", { status: 404, headers: common });
  return new Response(new Uint8Array(file.bytes), {
    headers: {
      ...common,
      "Content-Type": file.type,
      "Content-Disposition": file.type === "application/pdf" ? `attachment; filename="${known.toLowerCase()}.pdf"` : "inline",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
}
