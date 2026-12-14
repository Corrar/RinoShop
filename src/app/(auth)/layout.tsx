import Image from "next/image";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { Wordmark } from "@/components/brand/logo";
import appPhones from "../../../public/auth/app-phones.webp";

/**
 * Telas de entrar e cadastrar, minimalistas em três cores: laranja da marca,
 * branco e preto. No computador, painel laranja fixo à esquerda e o formulário
 * em fundo branco à direita. No celular, faixa laranja no topo e o formulário
 * numa folha branca por cima dela.
 */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-brand lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:bg-white">
      {/* celular: faixa laranja com voltar, logo, a frase da marca e o app espiando por trás da folha branca */}
      <header className="relative overflow-hidden px-4 pb-12 pt-3 text-white lg:hidden">
        <div className="relative z-10 flex h-11 items-center">
          <Link
            href="/"
            aria-label="Voltar ao início"
            className="grid size-10 place-items-center rounded-full transition-colors hover:bg-white/15"
          >
            <ChevronLeft className="size-6" strokeWidth={2} />
          </Link>
          <Link href="/" aria-label="Vitraa, início" className="absolute left-1/2 -translate-x-1/2">
            <Wordmark className="h-[22px] text-white" />
          </Link>
        </div>
        <p className="rise relative z-10 mt-6 px-1 text-[27px] font-bold leading-[1.02] tracking-[-0.04em]">
          Rinópolis
          <br />
          inteira num
          <br />
          só app.
        </p>
        <Image
          src={appPhones}
          alt=""
          aria-hidden="true"
          fetchPriority="high"
          sizes="(min-width: 1024px) 1px, 230px"
          className="auth-phones-in pointer-events-none absolute -right-5 top-[58px] w-[min(56vw,230px)] select-none"
        />
      </header>

      {/* computador: painel laranja fixo, com o app em dois celulares (como os cartões das referências) */}
      <aside
        aria-label="Vitraa"
        className="sticky top-0 hidden h-dvh flex-col overflow-hidden bg-brand px-14 py-12 text-white lg:flex xl:px-20"
      >
        {/* luz suave vinda do canto, só branco sobre o laranja */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -left-[20%] -top-[30%] size-[80%] rounded-full bg-[radial-gradient(closest-side,rgb(255_255_255/0.14),transparent)]"
        />
        <Link href="/" aria-label="Vitraa, início" className="relative z-10 self-start">
          <Wordmark className="h-9 text-white" />
        </Link>

        <div className="rise relative z-10 mt-[9vh] max-w-[460px]">
          <p className="text-[52px] font-bold leading-[.98] tracking-[-0.045em] xl:text-[60px]">
            Rinópolis inteira
            <br />
            num só app.
          </p>
          <p className="mt-5 max-w-[360px] text-[17px] leading-snug">
            Lojas, restaurantes e serviços da cidade, com pedido direto para a loja.
          </p>
        </div>

        <Image
          src={appPhones}
          alt="O app Vitraa no celular: a tela inicial e a página de uma loja"
          fetchPriority="high"
          sizes="(min-width: 1024px) 620px, 1px"
          className="auth-phones-in pointer-events-none absolute -bottom-[14%] -right-[6%] w-[min(86%,620px,calc((100dvh-400px)*1.15))] select-none"
        />
        <p className="absolute bottom-6 left-14 z-10 text-[11.5px] font-medium text-white/75 xl:left-20">Imagem ilustrativa</p>
      </aside>

      {/* formulário: folha branca */}
      <main className="relative -mt-7 min-h-[calc(100dvh-140px)] rounded-t-[28px] bg-white px-5 pb-14 pt-8 sm:px-8 lg:mt-0 lg:flex lg:min-h-dvh lg:flex-col lg:rounded-none lg:px-12 lg:py-10">
        <Link
          href="/"
          className="hidden h-10 items-center gap-1 self-end rounded-full px-3 text-[14px] font-medium text-ink transition-colors hover:bg-ink/5 lg:inline-flex"
        >
          <ChevronLeft className="size-4" /> Voltar ao início
        </Link>
        <div className="stagger mx-auto w-full max-w-[400px] lg:my-auto lg:py-10">{children}</div>
      </main>
    </div>
  );
}
