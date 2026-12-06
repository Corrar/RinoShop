import { readUpload } from "@/lib/storage";

export async function GET(_req: Request, ctx: RouteContext<"/api/uploads/[file]">) {
  const { file } = await ctx.params;
  const found = await readUpload(file);
  if (!found) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(found.data), {
    headers: { "Content-Type": found.type, "Cache-Control": "public, max-age=31536000, immutable" },
  });
}
