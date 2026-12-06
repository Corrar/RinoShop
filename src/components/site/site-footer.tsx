import Link from "next/link";
import { ArrowUpRight, Store } from "lucide-react";
import { Logo } from "@/components/brand/logo";

export function SiteFooter({ categories }: { categories: { slug: string; name: string }[] }) {
  return (
    <footer className="mt-20 border-t-[.5px] border-line bg-[#0E0E0D] pb-24 md:pb-0">
      <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8">
        {/* CTA lojista */}
        <div className="relative -translate-y-10 overflow-hidden rounded-[30px] bg-coral p-6 text-white shadow-vivid sm:p-10">
          <div
            className="pointer-events-none absolute inset-0 opacity-30"
            style={{
              backgroundImage: "radial-gradient(rgb(255 255 255 / .6) 1px, transparent 1.4px)",
              backgroundSize: "20px 20px",
              maskImage: "linear-gradient(110deg, transparent 35%, #000)",
            }}
          />
          <div className="relative flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
            <div className="max-w-xl">
              <div className="font-mono text-[11px] uppercase tracking-[.14em] opacity-80">Para lojistas</div>
              <h2 className="mt-2 font-display text-[30px] font-bold leading-[1] tracking-[-0.045em] sm:text-[40px]">
                Sua loja na vitrine de Rinópolis.
              </h2>
              <p className="mt-3 text-[14.5px] opacity-85">
                Página própria, catálogo, cupons e clientes chamando no WhatsApp. Cadastro grátis em minutos.
              </p>
            </div>
            <Link
              href="/cadastro/empresa"
              className="group inline-flex h-12 shrink-0 items-center justify-center gap-2 self-start rounded-full bg-white px-6 text-[15px] font-semibold text-ink shadow-key transition-transform duration-200 ease-spring hover:-translate-y-px md:self-auto"
            >
              <Store className="size-4" /> Cadastre sua loja
              <ArrowUpRight className="size-4 transition-transform duration-300 ease-spring group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
            </Link>
          </div>
        </div>

        <div className="grid gap-10 pb-10 sm:grid-cols-2 lg:grid-cols-[1.4fr_2fr_1fr]">
          <div>
            <Logo />
            <p className="mt-3 max-w-xs text-[13.5px] leading-relaxed text-fg-3">
              O hub do comércio de Rinópolis (SP): lojas, serviços, delivery e cupons num só lugar.
            </p>
          </div>
          <div>
            <div className="eyebrow mb-3 !text-fg-3">Categorias</div>
            <ul className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-[13.5px] sm:grid-cols-3">
              {categories.slice(0, 12).map((c) => (
                <li key={c.slug}>
                  <Link href={`/categoria/${c.slug}`} className="text-fg-2 transition-colors hover:text-fg">
                    {c.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <div className="eyebrow mb-3 !text-fg-3">RinoShop</div>
            <ul className="grid gap-1.5 text-[13.5px]">
              <li>
                <Link href="/buscar" className="text-fg-2 hover:text-fg">
                  Buscar
                </Link>
              </li>
              <li>
                <Link href="/cupons" className="text-fg-2 hover:text-fg">
                  Cupons ativos
                </Link>
              </li>
              <li>
                <Link href="/favoritos" className="text-fg-2 hover:text-fg">
                  Meus favoritos
                </Link>
              </li>
              <li>
                <Link href="/cadastro/empresa" className="text-fg-2 hover:text-fg">
                  Cadastre seu negócio
                </Link>
              </li>
              <li>
                <Link href="/painel" className="text-fg-2 hover:text-fg">
                  Área do lojista
                </Link>
              </li>
            </ul>
          </div>
        </div>
        <div className="flex flex-col gap-2 border-t-[.5px] border-line py-6 text-[12px] text-fg-3 sm:flex-row sm:justify-between">
          <span>© {new Date().getFullYear()} RinoShop · Rinópolis, SP</span>
          <span>Feito com carinho para o comércio local.</span>
        </div>
      </div>
    </footer>
  );
}
