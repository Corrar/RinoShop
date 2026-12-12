import Link from "next/link";
import { Search } from "lucide-react";
import { Emoji } from "@/components/brand/emoji";
import { SiteChrome } from "@/components/site/site-chrome";

/** 404 com a moldura do site: busca no topo e barra inferior no celular, para não deixar ninguém sem saída */
export default function NotFound() {
  return (
    <SiteChrome>
      <div className="mx-auto grid w-full max-w-md grid-cols-[minmax(0,1fr)] content-center justify-items-center gap-2 px-6 py-16 text-center md:py-24">
        <div className="relative mb-3 grid size-[112px] place-items-center">
          <span aria-hidden className="absolute inset-0 rounded-full bg-sunken" />
          <Emoji char="🔍" className="relative text-[56px] drop-shadow-[0_8px_10px_rgb(0_0_0/.12)]" />
        </div>
        <p className="text-[13px] font-semibold uppercase tracking-[.08em] text-coral">Erro 404</p>
        <h1 className="text-[22px] font-semibold text-ink">Página não encontrada</h1>
        <p className="text-[14px] leading-relaxed text-fg-2">
          O endereço pode ter mudado ou não existe mais. Bora procurar o que você precisa em Rinópolis?
        </p>
        <form action="/buscar" role="search" className="mt-4 flex w-full items-center gap-2 rounded-full border-[1.5px] border-ink bg-card pl-4 pr-1.5">
          <Search className="size-4 shrink-0 text-fg-3" aria-hidden />
          <label htmlFor="q404" className="sr-only">
            Buscar lojas e produtos
          </label>
          <input
            id="q404"
            name="q"
            type="search"
            placeholder="Pizza, farmácia, pão de queijo…"
            className="h-12 min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-fg-3"
          />
          <button type="submit" className="h-9 rounded-full bg-coral px-4 text-[13.5px] font-semibold text-white transition-[filter] hover:brightness-95">
            Buscar
          </button>
        </form>
        <Link href="/" className="mt-2 text-[14px] font-semibold text-ink underline-offset-4 hover:underline">
          Ir para o início
        </Link>
      </div>
    </SiteChrome>
  );
}
