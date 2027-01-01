import { beforeEach, expect, it, vi } from "vitest";

const { fetchPublic, saveImageBytes } = vi.hoisted(() => ({ fetchPublic: vi.fn(), saveImageBytes: vi.fn() }));
vi.mock("@/lib/link-read/fetch", () => ({ fetchPublic }));
vi.mock("@/lib/storage", () => ({ saveImageBytes }));
import { bringPhoto } from "@/lib/link-read/bring";
import { MAX_UPLOAD_BYTES } from "@/lib/upload-limits";

beforeEach(() => vi.resetAllMocks());
const FROM = "https://pastel.exemplo.com.br/a.jpg";

it("baixa pela porta segura, com teto e prazo, e devolve o endereço nosso", async () => {
  const bytes = Buffer.from([1]);
  fetchPublic.mockResolvedValue({ url: new URL(FROM), type: "image/jpeg", bytes });
  saveImageBytes.mockResolvedValue("/uploads/x.webp");
  expect(await bringPhoto(FROM)).toBe("/uploads/x.webp");
  expect(fetchPublic).toHaveBeenCalledWith(FROM, { accept: expect.any(String), max: MAX_UPLOAD_BYTES, signal: expect.any(AbortSignal) });
  expect(saveImageBytes).toHaveBeenCalledWith(bytes);
});
it("recusa do site ou arquivo que não é imagem: null, e nada é guardado à toa", async () => {
  fetchPublic.mockResolvedValue({ code: "BLOCKED", error: "x" });
  expect(await bringPhoto(FROM)).toBeNull();
  expect(saveImageBytes).not.toHaveBeenCalled();
  fetchPublic.mockResolvedValue({ url: new URL(FROM), type: "", bytes: Buffer.from("oi") });
  saveImageBytes.mockRejectedValue(new Error("não é imagem"));
  expect(await bringPhoto(FROM)).toBeNull();
});
