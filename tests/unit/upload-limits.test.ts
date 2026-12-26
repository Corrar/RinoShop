import { describe, expect, it } from "vitest";
import { MAX_SOURCE_BYTES, MAX_UPLOAD_BYTES, PLATFORM_BODY_LIMIT, uploadPlan } from "@/lib/upload-limits";

const MB = 1024 * 1024;
const photo = (size: number, type = "image/jpeg") => ({ size, type });

describe("envio de foto (/api/upload)", () => {
  it("o arquivo que sobe cabe no limite de corpo da Vercel (4,5 MB), com folga para o multipart", () => {
    expect(MAX_UPLOAD_BYTES + 64 * 1024).toBeLessThanOrEqual(PLATFORM_BODY_LIMIT);
  });

  it("foto de celular de 4,8 MB, sem recorte, é reduzida no navegador em vez de dar erro", () => {
    expect(uploadPlan(photo(4.8 * MB), false)).toEqual({ kind: "shrink" });
    expect(uploadPlan(photo(20 * MB, "image/png"), false)).toEqual({ kind: "shrink" });
    // pequena: sobe como está (o servidor reduz e converte)
    expect(uploadPlan(photo(2 * MB), false)).toEqual({ kind: "direct" });
  });

  it("com recorte, a original pode ser grande; GIF não é reduzido (perderia a animação)", () => {
    expect(uploadPlan(photo(20 * MB), true)).toEqual({ kind: "crop" });
    expect(uploadPlan(photo(3 * MB, "image/gif"), true)).toEqual({ kind: "direct" });
    const gif = uploadPlan(photo(4.8 * MB, "image/gif"), false);
    expect(gif.kind).toBe("error");
    expect(gif.kind === "error" && gif.message).toContain("4 MB");
  });

  it("AVIF é sempre convertido no navegador: o servidor não abre esse formato", () => {
    expect(uploadPlan(photo(300 * 1024, "image/avif"), false)).toEqual({ kind: "shrink" });
    expect(uploadPlan(photo(6 * MB, "image/avif"), false)).toEqual({ kind: "shrink" });
    // com recorte, a foto recortada já sai em outro formato
    expect(uploadPlan(photo(300 * 1024, "image/avif"), true)).toEqual({ kind: "crop" });
    expect(uploadPlan(photo(MAX_SOURCE_BYTES + 1, "image/avif"), false).kind).toBe("error");
  });

  it("acima do limite da original, ou formato estranho: erro com o limite certo", () => {
    const big = uploadPlan(photo(MAX_SOURCE_BYTES + 1), false);
    expect(big.kind === "error" && big.message).toContain("25 MB");
    expect(uploadPlan(photo(1000, "application/pdf"), false).kind).toBe("error");
  });
});
