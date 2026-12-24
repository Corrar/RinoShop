import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { storeSlugByReviewCode } from "@/lib/visit-review";
import { buttonClass } from "@/components/ui/button";

export const metadata: Metadata = { title: "Avaliar a loja", robots: { index: false, follow: false } };

/** Endereço curto do QR code de avaliação (deixa o código do cartaz mais simples): leva à página da loja */
export default async function ReviewCodePage(props: PageProps<"/a/[code]">) {
  const { code } = await props.params;
  const slug = await storeSlugByReviewCode(code);
  if (slug) redirect(`/loja/${slug}/avaliar?c=${code}`);
  return (
    <div className="mx-auto max-w-[460px] px-4 pb-12 pt-6 md:pt-12">
      <div className="rounded-[22px] bg-card p-6 shadow-float">
        <h1 className="text-[20px] font-semibold text-ink">Este QR code não vale mais</h1>
        <p className="mt-1 text-[14.5px] leading-relaxed text-fg-2">
          A loja trocou o código de avaliação. Peça o novo no balcão. Se você fez o pedido pelo app, avalie em Meus pedidos.
        </p>
      </div>
      <Link href="/" className={buttonClass("ink", "lg", "mt-4 w-full")}>
        Ver as lojas da cidade
      </Link>
    </div>
  );
}
