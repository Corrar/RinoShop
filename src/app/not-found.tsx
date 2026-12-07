import Link from "next/link";
import { Emoji } from "@/components/brand/emoji";
import { Logo } from "@/components/brand/logo";

export default function NotFound() {
  return (
    <div className="grid min-h-dvh grid-rows-[auto_1fr] bg-bg">
      <header className="border-b border-line">
        <div className="mx-auto flex h-14 max-w-[1200px] items-center px-4 md:h-[72px] sm:px-6">
          <Logo />
        </div>
      </header>
      <main className="mx-auto grid max-w-md content-center justify-items-center gap-2 px-6 py-16 text-center">
        <div className="relative mb-3 grid size-[112px] place-items-center">
          <span aria-hidden className="absolute inset-0 rounded-full bg-sunken" />
          <Emoji char="🔍" className="relative text-[56px] drop-shadow-[0_8px_10px_rgb(0_0_0/.12)]" />
          <Emoji char="🏙️" className="absolute -bottom-1 -left-2 rotate-[-10deg] text-[30px]" />
        </div>
        <p className="text-[13px] font-semibold uppercase tracking-[.08em] text-coral">Erro 404</p>
        <h1 className="text-[22px] font-semibold text-ink">Página não encontrada</h1>
        <p className="text-[14px] leading-relaxed text-fg-2">
          O endereço pode ter mudado ou não existe mais. Bora procurar o que você precisa em Rinópolis?
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Link
            href="/buscar"
            className="inline-flex h-11 items-center rounded-[8px] bg-coral px-5 text-[14px] font-semibold text-white transition-[filter] hover:brightness-95"
          >
            Buscar na cidade
          </Link>
          <Link
            href="/"
            className="inline-flex h-11 items-center rounded-[8px] px-5 text-[14px] font-semibold text-coral transition-colors hover:bg-coral-soft"
          >
            Ir para o início
          </Link>
        </div>
      </main>
    </div>
  );
}
