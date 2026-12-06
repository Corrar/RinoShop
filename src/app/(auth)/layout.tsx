import Link from "next/link";
import { ArrowLeft, Store, TicketPercent } from "lucide-react";
import { Logo } from "@/components/brand/logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      {/* painel da marca (desktop) */}
      <aside className="relative hidden overflow-hidden border-r-[.5px] border-line bg-[#0E0E0D] lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div className="aurora" />
        <div className="dots" />
        <Logo className="relative" />
        <div className="relative max-w-md">
          <div className="eyebrow mb-4">Rinópolis · SP</div>
          <h2 className="font-display text-[52px] font-bold leading-[0.95] tracking-[-0.05em]">
            A cidade inteira
            <br />
            <span className="text-coral">no seu bolso.</span>
          </h2>
          <p className="mt-5 text-[15px] leading-relaxed text-fg-2">
            Lojas, restaurantes, farmácias e serviços de Rinópolis com cupons de verdade, horários
            atualizados e contato direto pelo WhatsApp.
          </p>
          <div className="mt-10 grid grid-cols-2 gap-3">
            <div className="rotate-[-2deg] rounded-[26px] bg-amber p-5 text-ink shadow-vivid">
              <div className="flex items-center gap-2">
                <span className="grid size-7 place-items-center rounded-full bg-white/45">
                  <TicketPercent className="size-3.5" />
                </span>
                <span className="font-mono text-[11px] uppercase tracking-[.12em] opacity-75">Cupons</span>
              </div>
              <div className="mt-4 font-display text-[40px] font-bold leading-none tracking-[-0.045em]">-15%</div>
              <div className="mt-1 text-[13px] opacity-70">na primeira compra</div>
            </div>
            <div className="translate-y-4 rotate-[2deg] rounded-[26px] bg-lavender p-5 text-ink shadow-vivid">
              <div className="flex items-center gap-2">
                <span className="grid size-7 place-items-center rounded-full bg-white/45">
                  <Store className="size-3.5" />
                </span>
                <span className="font-mono text-[11px] uppercase tracking-[.12em] opacity-75">Lojas</span>
              </div>
              <div className="mt-4 font-display text-[40px] font-bold leading-none tracking-[-0.045em]">+30</div>
              <div className="mt-1 text-[13px] opacity-70">abertas pra você</div>
            </div>
          </div>
        </div>
        <p className="relative text-[12px] text-fg-3">© {new Date().getFullYear()} RinoShop — feito em Rinópolis.</p>
      </aside>

      <main className="relative flex flex-col px-5 py-6 sm:px-8 lg:px-12">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-72 overflow-hidden lg:hidden">
          <div className="aurora opacity-70" />
        </div>
        <div className="relative flex items-center justify-between">
          <Logo className="lg:hidden" />
          <Link
            href="/"
            className="ml-auto inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] text-fg-2 transition-colors hover:bg-hover hover:text-fg"
          >
            <ArrowLeft className="size-3.5" /> Voltar ao início
          </Link>
        </div>
        <div className="relative mx-auto flex w-full max-w-[420px] flex-1 flex-col justify-center py-10 animate-fade-up">
          {children}
        </div>
      </main>
    </div>
  );
}
