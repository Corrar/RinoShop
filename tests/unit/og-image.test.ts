/** A imagem do cartão de link só busca foto nossa, sem seguir desvio. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { remoteImage } from "@/lib/og";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("remoteImage", () => {
  it("outro endereço não é buscado; foto nossa é", async () => {
    vi.stubEnv("BLOB_PUBLIC_HOST", "abc.public.blob.vercel-storage.com");
    const get = vi.fn(async () => new Response("x"));
    vi.stubGlobal("fetch", get);
    for (const u of ["http://127.0.0.1/a.png", "https://outro.site/a.png", "https://outra.public.blob.vercel-storage.com/uploads/00000000-0000-0000-0000-000000000000.png", null])
      expect(await remoteImage(u)).toBeNull();
    expect(get).not.toHaveBeenCalled();
    for (const u of ["/api/uploads/00000000-0000-0000-0000-000000000000.png", "https://abc.public.blob.vercel-storage.com/uploads/00000000-0000-0000-0000-000000000000.png"])
      expect((await remoteImage(u))?.toString()).toBe("x");
    expect(get).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ redirect: "error" }));
  });
});
