import Link from "next/link";
import { ArrowRight, ShoppingBag, Store, TicketPercent } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Mascot } from "@/components/brand/mascot";
import { HideOn } from "@/components/site/hide-on";

const PERKS = [
  { icon: Store, title: "Página própria", text: "Cardápio, fotos, horários e contatos" },
  { icon: TicketPercent, title: "Cupons", text: "Atraia clientes com descontos" },
  { icon: ShoppingBag, title: "Pedidos pelo app", text: "Receba e acompanhe pelo painel" },
];

export function SiteFooter({ categories }: { categories: { slug: string; name: string }[] }) {
  const link = "text-fg-2 transition-colors hover:text-ink";
  return (
    <footer className="mt-10 bg-bg pb-24 md:pb-0">
      <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
        {/* sem nenhuma loja na cidade, a home já é o convite (tela de lançamento): não repete aqui */}
        <HideOn paths={categories.length === 0 ? ["/"] : []}>
        {/* CTA lojista: cartão escuro com o mascote espiando por cima da borda */}
        <section aria-labelledby="cta-lojista" className="relative mt-[72px] sm:mt-20">
          <span aria-hidden className="pointer-events-none absolute -top-[58px] right-5 z-10 sm:-top-[66px] sm:right-10 lg:left-[38%] lg:right-auto">
            <Mascot className="w-[92px] drop-shadow-[0_8px_10px_rgb(0_0_0/.22)] sm:w-[106px]" />
          </span>
          <div className="relative overflow-hidden rounded-[28px] bg-ink px-5 pb-5 pt-6 text-white shadow-[0_24px_48px_-24px_rgb(0_0_0/.5)] sm:px-8 sm:pb-7 sm:pt-8">
            {/* brilho quente atrás do mascote */}
            <span
              aria-hidden
              className="pointer-events-none absolute -right-16 -top-24 size-[300px] rounded-full lg:left-[calc(38%-90px)] lg:right-auto bg-[radial-gradient(closest-side,rgb(233_69_47/.38),transparent)]"
            />
            <div className="relative grid gap-6 lg:grid-cols-[1.1fr_1fr] lg:items-end lg:gap-10">
              <div className="max-w-[34ch] pr-16 sm:pr-24 lg:pr-0">
                <p className="text-[13px] font-semibold tracking-[-0.01em] text-[#ff8a70]">Vitraa para negócios</p>
                <h2 id="cta-lojista" className="mt-1.5 text-[24px] font-semibold leading-[1.15] tracking-[-0.01em] sm:text-[28px]">
                  Tem um negócio em Rinópolis?
                </h2>
                <p className="mt-2 text-[14.5px] leading-relaxed text-white/65">
                  Coloque sua loja no app da cidade. O cadastro é grátis e leva poucos minutos.
                </p>
              </div>

              <ul className="grid gap-2 text-[14px]">
                {PERKS.map(({ icon: Icon, title, text }) => (
                  <li key={title} className="flex items-center gap-3 rounded-[18px] bg-white/[.06] px-3 py-2.5">
                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-white/10 text-white">
                      <Icon className="size-[17px]" />
                    </span>
                    <span className="min-w-0">
                      <b className="block font-semibold text-white">{title}</b>{" "}
                      <span className="block text-[12.5px] text-white/55">{text}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="relative mt-5 flex flex-col gap-2 sm:mt-6 sm:flex-row sm:items-center">
              <Link
                href="/cadastro/empresa"
                className="group inline-flex h-12 items-center justify-center gap-2 rounded-full bg-white px-6 text-[15px] font-semibold text-ink transition-transform active:scale-[.97]"
              >
                Cadastrar minha loja
                <ArrowRight className="size-[18px] transition-transform group-hover:translate-x-0.5" />
              </Link>
              <Link
                href="/painel"
                className="inline-flex h-12 items-center justify-center rounded-full px-5 text-[14px] font-medium text-white/70 transition-colors hover:bg-white/10 hover:text-white"
              >
                Já tenho loja · Área do lojista
              </Link>
            </div>
          </div>
        </section>

        </HideOn>

        <div className="grid gap-8 py-10 sm:grid-cols-2 lg:grid-cols-[1.4fr_2fr_1fr]">
          <div>
            <Logo />
            <p className="mt-3 max-w-xs text-[14px] leading-relaxed text-fg-2">
              O hub do comércio de Rinópolis (SP): lojas, serviços, delivery e cupons num só lugar.
            </p>
          </div>
          {categories.length > 0 ? (
            <div>
              <h2 className="mb-3 text-[15px] font-semibold text-ink">Categorias</h2>
              <ul className="grid grid-cols-2 gap-x-6 gap-y-2 text-[14px] sm:grid-cols-3">
                {categories.map((c) => (
                  <li key={c.slug}>
                    <Link href={`/categoria/${c.slug}`} className={link}>
                      {c.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            // sem lojas ainda, sem categorias: só guarda a coluna no desktop
            <div aria-hidden="true" className="hidden lg:block" />
          )}
          <div>
            <h2 className="mb-3 text-[15px] font-semibold text-ink">Vitraa</h2>
            <ul className="grid grid-cols-2 gap-x-6 gap-y-2 text-[14px] sm:grid-cols-1">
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
          <span>© {new Date().getFullYear()} Vitraa · Rinópolis, SP</span>{" "}
          <span className="flex flex-wrap gap-x-4 gap-y-1">
            <Link href="/termos" className="hover:text-fg-2">
              Termos de uso
            </Link>{" "}
            <Link href="/privacidade" className="hover:text-fg-2">
              Privacidade
            </Link>{" "}
            <span>Feito com carinho para o comércio local.</span>
          </span>
        </div>
      </div>
    </footer>
  );
}
