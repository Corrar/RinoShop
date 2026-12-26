/** Link do cartão fidelidade mandado no WhatsApp: título próprio não pode apagar a imagem da loja. */
import type { ResolvingMetadata } from "next";
import { expect, it, vi } from "vitest";

vi.mock("@/lib/queries/public", () => ({ getStorePage: async () => ({ slug: "bela", name: "Bela" }), parseSource: () => "DIRECT", recordStoreView: async () => {} }));
import { generateMetadata } from "@/app/(site)/loja/[slug]/cartao/page";

it("o link do cartão herda a imagem da página da loja", async () => {
  const image = { url: "https://x.app/loja/bela/opengraph-image" };
  const meta = await generateMetadata(
    { params: Promise.resolve({ slug: "bela" }), searchParams: Promise.resolve({}) },
    Promise.resolve({ openGraph: { images: [image] } }) as unknown as ResolvingMetadata,
  );
  expect(meta.openGraph).toMatchObject({ title: "Cartão fidelidade · Bela", images: [image] });
});
