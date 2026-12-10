import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Emoji } from "@/components/brand/emoji";

export function SiteFooter({ categories }: { categories: { slug: string; name: string }[] }) {
  const link = "text-fg-2 transition-colors hover:text-ink";
  return (
    <footer className="mt-16 bg-bg pb-24 md:pb-0">
      <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
        {/* CTA lojista (balão cinza com o mascote da loja) */}
        <Link
          href="/cadastro/empresa"
          className="group mt-8 flex items-center gap-4 rounded-[22px] bg-sunken p-4 transition-colors hover:bg-raised sm:p-5"
        >
          <span aria-hidden className="shrink-0 text-[44px] leading-none transition-transform duration-300 ease-spring group-hover:-rotate-6 group-hover:scale-110">
            <Emoji char="🏪" />
          </span>
          <span className="grid min-w-0 flex-1 gap-0.5">
            <b className="text-[16px] font-semibold text-ink">Tem um negócio em Rinópolis?</b>
            <span className="text-[13.5px] text-fg-2">
              Cadastre sua loja grátis: página própria, cupons e pedidos pelo app.
            </span>
          </span>
          <span className="hidden h-9 shrink-0 items-center gap-1.5 rounded-full bg-card px-4 text-[13.5px] font-medium text-ink shadow-float sm:inline-flex">
            Cadastrar <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
          </span>
        </Link>

        <div className="grid gap-8 py-10 sm:grid-cols-2 lg:grid-cols-[1.4fr_2fr_1fr]">
          <div>
            <Logo />
            <p className="mt-3 max-w-xs text-[14px] leading-relaxed text-fg-2">
              O hub do comércio de Rinópolis (SP): lojas, serviços, delivery e cupons num só lugar.
            </p>
          </div>
          <div>
            <h2 className="mb-3 text-[15px] font-semibold text-ink">Categorias</h2>
            <ul className="grid grid-cols-2 gap-x-6 gap-y-2 text-[14px] sm:grid-cols-3">
              {categories.slice(0, 12).map((c) => (
                <li key={c.slug}>
                  <Link href={`/categoria/${c.slug}`} className={link}>
                    {c.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="mb-3 text-[15px] font-semibold text-ink">PedeRino</h2>
            <ul className="grid gap-2 text-[14px]">
              <li>
                <Link href="/buscar" className={link}>
                  Buscar
                </Link>
              </li>
              <li>
                <Link href="/cupons" className={link}>
                  Cupons ativos
                </Link>
              </li>
              <li>
                <Link href="/pedidos" className={link}>
                  Meus pedidos
                </Link>
              </li>
              <li>
                <Link href="/favoritos" className={link}>
                  Meus favoritos
                </Link>
              </li>
              <li>
                <Link href="/baixar" className={link}>
                  Baixe o app
                </Link>
              </li>
              <li>
                <Link href="/cadastro/empresa" className={link}>
                  Cadastre seu negócio
                </Link>
              </li>
              <li>
                <Link href="/painel" className={link}>
                  Área do lojista
                </Link>
              </li>
            </ul>
          </div>
        </div>
        <div className="flex flex-col gap-1 border-t border-line py-6 text-[12.5px] text-fg-3 sm:flex-row sm:justify-between">
          <span>© {new Date().getFullYear()} PedeRino · Rinópolis, SP</span>
          <span className="flex flex-wrap gap-x-4 gap-y-1">
            <Link href="/termos" className="hover:text-fg-2">
              Termos de uso
            </Link>
            <Link href="/privacidade" className="hover:text-fg-2">
              Privacidade
            </Link>
            <span>Feito com carinho para o comércio local.</span>
          </span>
        </div>
      </div>
    </footer>
  );
}
