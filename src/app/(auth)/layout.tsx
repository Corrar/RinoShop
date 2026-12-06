import Link from "next/link";
import { ChevronLeft, Heart, Store, TicketPercent } from "lucide-react";
import { Logo } from "@/components/brand/logo";

const PERKS = [
  { icon: Heart, title: "Lojas favoritas", text: "Salve quem você mais pede e peça de novo em um toque." },
  { icon: TicketPercent, title: "Cupons da cidade", text: "Descontos e entrega grátis das lojas de Rinópolis." },
  { icon: Store, title: "Direto com a loja", text: "Pedido pronto no WhatsApp, sem taxa de app." },
];

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-bg">
      {/* topo branco: voltar + logo */}
      <header className="border-b border-line">
        <div className="mx-auto flex h-14 max-w-[1200px] items-center gap-2 px-2 sm:px-6 md:h-[72px]">
          <Link
            href="/"
            aria-label="Voltar ao início"
            className="grid size-10 place-items-center rounded-full text-coral transition-colors hover:bg-coral-soft md:hidden"
          >
            <ChevronLeft className="size-6" strokeWidth={2} />
          </Link>
          <Logo className="max-md:absolute max-md:left-1/2 max-md:-translate-x-1/2" />
          <Link
            href="/"
            className="ml-auto hidden h-10 items-center gap-1 rounded-[8px] px-3 text-[14px] font-medium text-coral transition-colors hover:bg-coral-soft md:inline-flex"
          >
            <ChevronLeft className="size-4" /> Voltar ao início
          </Link>
        </div>
      </header>

      <div className="mx-auto grid max-w-[1200px] gap-12 px-5 pb-16 pt-6 sm:px-6 md:pt-12 lg:grid-cols-[minmax(0,440px)_1fr] lg:gap-20">
        <main className="w-full max-w-[440px] justify-self-center lg:justify-self-start">{children}</main>

        {/* vantagens (desktop) */}
        <aside className="hidden self-start rounded-[12px] bg-sunken p-8 lg:block" aria-label="Por que criar uma conta">
          <h2 className="text-[20px] font-semibold text-ink">Rinópolis inteira num só app</h2>
          <p className="mt-1 text-[14px] text-fg-2">Lojas, restaurantes, farmácias e serviços com horários atualizados.</p>
          <ul className="mt-6 grid gap-5">
            {PERKS.map((p) => (
              <li key={p.title} className="flex items-start gap-3.5">
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-card text-coral">
                  <p.icon className="size-5" strokeWidth={1.8} />
                </span>
                <span className="grid gap-0.5">
                  <b className="text-[15px] font-medium text-ink">{p.title}</b>
                  <span className="text-[14px] text-fg-2">{p.text}</span>
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-8 flex items-center gap-3 rounded-[8px] bg-card p-4">
            <span aria-hidden className="text-[28px] leading-none">
              🛵
            </span>
            <p className="text-[14px] text-fg">
              <b className="font-medium text-mint">Entrega Grátis</b> em várias lojas da cidade
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
