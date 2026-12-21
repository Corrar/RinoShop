import Link from "next/link";
import { ArrowLeft } from "lucide-react";

/** 404 dentro do painel: mantém o menu do lojista em vez de cair na tela do app do cliente */
export default function PanelNotFound() {
  return (
    <div className="mx-auto grid max-w-[460px] justify-items-center gap-3 rounded-[30px] bg-card px-6 py-12 text-center shadow-float">
      <p className="eyebrow">Não encontrado</p>
      <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-ink">Esse item não existe mais</h1>
      <p className="text-[14px] leading-relaxed text-fg-2">
        Ele pode ter sido removido ou ser de outra loja. Volte para o painel e siga por lá.
      </p>
      <Link
        href="/painel"
        className="mt-2 inline-flex h-11 items-center gap-1.5 rounded-full bg-ink px-5 text-[14px] font-semibold text-on-ink transition-opacity hover:opacity-90"
      >
        <ArrowLeft className="size-4" /> Voltar ao painel
      </Link>
    </div>
  );
}
