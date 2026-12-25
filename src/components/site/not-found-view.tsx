import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { House, ReceiptText, Search, TicketPercent } from "lucide-react";
import { getCategories } from "@/lib/queries/public";
import { Mascot } from "@/components/brand/mascot";
import { Card, RowLink, TagPill } from "@/app/(site)/perfil/parts";

/*
 * Tela de "não encontrado" no estilo das telas de configurações do app de referência
 * (o mesmo do Perfil): cartões brancos grandes, título forte, legenda cinza, pílulas com
 * contorno e o Rino no lugar do zero do "404". Sempre oferece saída: busca, atalhos e
 * as categorias que têm loja.
 */

export async function NotFoundView({
  tag = "Erro 404",
  title,
  text,
  primary = { href: "/", label: "Ir para o início" },
}: {
  tag?: string;
  title: ReactNode;
  text: ReactNode;
  primary?: { href: string; label: string };
}) {
  const categories = (await getCategories().catch(() => [])).filter((c) => c.count > 0).slice(0, 10);

  return (
    <div className="mx-auto grid w-full max-w-[620px] gap-3 px-4 pb-10 pt-4 sm:gap-4 sm:px-6 sm:pb-14 sm:pt-5 md:pt-10">
      <section className="rise relative overflow-hidden rounded-[22px] bg-card px-4 pb-5 pt-6 text-center shadow-float sm:rounded-[28px] sm:px-10 sm:pb-9 sm:pt-10">
        <div aria-hidden className="dots pointer-events-none absolute inset-x-0 top-0 h-36 opacity-60 [mask-image:linear-gradient(#000,transparent)]" />

        {/* "4 Rino 4": o mascote faz o papel do zero */}
        <div aria-hidden className="relative flex items-end justify-center gap-1 sm:gap-2">
          <Digit />
          <Mascot priority sizes="170px" className="mb-1 w-[92px] drop-shadow-[0_14px_14px_rgb(120_40_10/.18)] sm:mb-2 sm:w-[160px]" />
          <Digit />
        </div>

        <TagPill size="sm" muted className="relative mt-3 sm:mt-4">
          {tag}
        </TagPill>
        <h1 className="relative mt-2.5 text-balance text-[21px] font-bold leading-[1.1] tracking-[-0.03em] text-ink sm:mt-3 sm:text-[30px]">{title}</h1>
        <p className="relative mx-auto mt-1.5 max-w-[380px] text-pretty text-[13px] leading-snug text-fg-2 sm:mt-2 sm:text-[14.5px]">{text}</p>

        <form
          action="/buscar"
          role="search"
          className="relative mx-auto mt-4 flex w-full max-w-[440px] items-center gap-2 rounded-full border-[1.5px] border-ink bg-card pl-4 pr-1.5 transition-shadow focus-within:shadow-[0_0_0_4px_var(--color-sunken)] sm:mt-6"
        >
          <Search className="size-4 shrink-0 text-fg-2 sm:size-[18px]" aria-hidden />
          <label htmlFor="q404" className="sr-only">
            Buscar lojas e produtos
          </label>
          <input
            id="q404"
            name="q"
            type="search"
            enterKeyHint="search"
            placeholder="Pizza, farmácia, açaí…"
            className="h-11 min-w-0 flex-1 bg-transparent text-[16px] text-ink outline-none placeholder:text-fg-3 sm:h-12 sm:text-[15px]"
          />
          <button
            type="submit"
            className="hit relative h-8 shrink-0 rounded-full bg-ink px-3.5 text-[13px] font-semibold text-on-ink transition-transform active:scale-[.96] sm:h-9 sm:px-4 sm:text-[13.5px]"
          >
            Buscar
          </button>
        </form>

        <Link
          href={primary.href}
          className="hit relative mt-3 inline-flex h-10 items-center justify-center rounded-full bg-sunken px-5 text-[13.5px] font-semibold text-ink transition-[background-color,transform] hover:bg-raised active:scale-[.97] sm:h-11 sm:px-6 sm:text-[14.5px]"
        >
          {primary.label}
        </Link>
      </section>

      <div className="rise overflow-hidden rounded-[20px] bg-card shadow-float sm:rounded-[26px]" style={{ "--d": 1 } as CSSProperties}>
        <h2 className="px-4 pb-0.5 pt-4 text-[16px] font-bold leading-tight tracking-[-0.02em] text-ink sm:px-6 sm:pb-1 sm:pt-5 sm:text-[20px]">Caminhos rápidos</h2>
        <div className="divide-y divide-line pb-1.5">
          <RowLink href="/" icon={<House />} title="Início" hint="Lojas abertas, destaques e o que tem de novo" />
          <RowLink href="/buscar" icon={<Search />} title="Buscar" hint="Lojas, pratos e produtos do comércio da Região" />
          <RowLink href="/cupons" icon={<TicketPercent />} title="Cupons" hint="Descontos e frete grátis das lojas" />
          <RowLink href="/pedidos" icon={<ReceiptText />} title="Meus pedidos" hint="Acompanhe um pedido em andamento" />
        </div>
      </div>

      {categories.length > 0 && (
        <Card className="rise" title="Explore por categoria" caption="As lojas da Região, separadas por tipo.">
          <ul className="flex flex-wrap gap-2">
            {categories.map((c) => (
              <li key={c.slug}>
                <Link href={`/categoria/${c.slug}`} className="group inline-flex rounded-full outline-offset-2">
                  <TagPill size="lg" className="transition-colors group-hover:bg-ink group-hover:text-on-ink">
                    {c.name}
                  </TagPill>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

function Digit() {
  return (
    <span className="select-none text-[80px] font-bold leading-[.8] tracking-[-0.07em] text-ink sm:text-[148px]">4</span>
  );
}
