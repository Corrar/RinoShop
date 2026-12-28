/* eslint-disable @next/next/no-img-element */
import type { Metadata } from "next";
import Link from "next/link";
import QRCode from "qrcode";
import { ChevronRight } from "lucide-react";
import { playStoreUrl, siteUrl } from "@/lib/site";
import { Emoji } from "@/components/brand/emoji";
import { AppIcon } from "@/components/pwa/install-card";
import { InAppInstallNote, InstallButton, InstallGuide } from "@/components/pwa/install-guide";

export const metadata: Metadata = {
  title: "Baixe o app",
  description: "Instale o Vitraa no celular ou no computador: grátis, leve e sem loja de apps. Lojas, cupons e pedidos do comércio da Região num toque.",
  alternates: { canonical: "/baixar" },
};

const PERKS: [emoji: string, title: string, text: string][] = [
  ["🚀", "Abre num toque", "Direto da tela inicial, sem barra do navegador e sem digitar endereço."],
  ["🎟️", "Cupons e pedidos à mão", "Atalhos para Buscar, Cupons e Meus pedidos ao segurar o ícone."],
  ["✨", "Leve de verdade", "Poucos MB no aparelho. Nada de baixar 100 MB de loja de apps."],
  ["🔁", "Sempre atualizado", "Novas lojas e cupons aparecem sozinhos, sem precisar atualizar nada."],
];

/** com a ficha da Play publicada (NEXT_PUBLIC_PLAY_STORE_URL), o Android baixa por lá */
const faq = (play: boolean): [q: string, a: string][] => [
  ["É grátis?", "Sim. Instalar e usar o Vitraa não custa nada — você só paga o que pedir direto para a loja."],
  play
    ? [
        "Preciso da Play Store ou da App Store?",
        "No Android, baixe o Vitraa pela Google Play. No iPhone e no computador, ele é instalado pelo próprio navegador (Safari, Chrome ou Edge), em segundos, e funciona como qualquer app da tela inicial.",
      ]
    : [
        "Preciso da Play Store ou da App Store?",
        "Não. O Vitraa é instalado pelo próprio navegador (Chrome, Edge ou Safari), em segundos, e funciona como qualquer app da tela inicial.",
      ],
  [
    "E se a internet cair?",
    "As lojas e telas que você já abriu continuam abrindo, do jeito que estavam na última visita, e a sacola fica guardada no aparelho. Para enviar o pedido é preciso ter internet: o app avisa e se atualiza sozinho quando o sinal volta.",
  ],
  [
    "Como desinstalo?",
    "Igual a qualquer app: segure o ícone e escolha Remover (celular), ou abra o app no computador e use o menu ⋮ › Desinstalar.",
  ],
];

export default async function DownloadPage() {
  const url = siteUrl();
  const play = playStoreUrl();
  const qr = await QRCode.toString(`${url}/baixar`, {
    type: "svg",
    margin: 2,
    errorCorrectionLevel: "M",
    color: { dark: "#1A1A1A", light: "#FFFFFF" },
  });
  const host = url.replace(/^https?:\/\//, "");

  return (
    <div className="mx-auto max-w-[1200px] px-4 pb-6 sm:px-6">
      <InAppInstallNote className="mt-3 md:mt-8" />
      {/* topo: chamada + botão + telefone com o app */}
      <section className="relative isolate mt-3 overflow-hidden rounded-[20px] bg-coral-soft px-5 pt-7 sm:px-8 md:mt-8 lg:grid lg:grid-cols-[1.1fr_1fr] lg:items-center lg:gap-10 lg:px-12 lg:pt-0">
        <span
          aria-hidden
          className="absolute inset-0 -z-10 opacity-60"
          style={{ backgroundImage: "radial-gradient(rgb(234 29 44 / .10) 1.4px, transparent 1.6px)", backgroundSize: "18px 18px" }}
        />
        <div className="rise text-center lg:py-14 lg:text-left">
          <AppIcon className="mx-auto size-16 rounded-[16px] lg:mx-0" />
          <p className="mt-4 text-[12px] font-semibold uppercase tracking-[.06em] text-coral">App Vitraa</p>
          <h1 className="mt-1 text-balance text-[28px] font-extrabold leading-[1.08] tracking-[-0.02em] text-ink sm:text-[36px] lg:text-[44px]">
            O comércio da Região no seu bolso
          </h1>
          <p className="mx-auto mt-3 max-w-[460px] text-pretty text-[15px] leading-relaxed text-fg-2 sm:text-[16px] lg:mx-0">
            Lojas, restaurantes, serviços e cupons da Região num app leve, que você instala direto do navegador.
          </p>
          <div className="mt-6 flex flex-col items-center gap-3 sm:flex-row sm:justify-center lg:justify-start">
            {play && (
              <a
                href={play}
                target="_blank"
                rel="noopener"
                className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-ink px-6 text-[15px] font-semibold text-on-ink transition-transform active:scale-[.97] sm:w-auto"
              >
                Baixar na Google Play
              </a>
            )}
            <InstallButton className="w-full sm:w-auto" />
            <Link
              href="#como-instalar"
              className="inline-flex h-12 items-center gap-1 rounded-full px-4 text-[15px] font-medium text-coral transition-colors hover:bg-coral/10"
            >
              Passo a passo <ChevronRight className="size-4" />
            </Link>
          </div>
          <p className="mt-3 text-[12.5px] text-fg-3">
            {play ? "Grátis · Android pela Google Play · iPhone e computador pelo navegador" : "Grátis · Android, iPhone e computador · sem loja de apps"}
          </p>

          {/* QR: só faz sentido quando a pessoa está no computador */}
          <div className="mt-8 hidden items-center gap-4 rounded-[14px] bg-card p-4 shadow-[0_1px_3px_rgb(0_0_0/.08)] lg:inline-flex">
            <img
              src={`data:image/svg+xml;utf8,${encodeURIComponent(qr)}`}
              alt={`QR code para abrir ${host}/baixar no celular`}
              width={104}
              height={104}
              className="size-[104px] shrink-0"
            />
            <span className="grid max-w-[220px] gap-1 text-left">
              <b className="text-[15px] font-semibold text-ink">Instale no celular</b>
              <span className="text-[13.5px] leading-snug text-fg-2">
                Aponte a câmera do celular para o código e siga o passo a passo.
              </span>
            </span>
          </div>
        </div>

        {/* telefone com a tela inicial do app */}
        <div className="relative mx-auto mt-8 w-[min(280px,78vw)] lg:mt-14 lg:w-[300px] lg:self-end">
          <Emoji char="🎟️" className="absolute -left-10 top-16 z-10 rotate-[-14deg] text-[52px] drop-shadow-[0_10px_10px_rgb(0_0_0/.18)] max-sm:-left-6 max-sm:text-[40px]" />
          <Emoji char="🛒" className="absolute -right-9 top-40 z-10 rotate-[10deg] text-[48px] drop-shadow-[0_10px_10px_rgb(0_0_0/.18)] max-sm:-right-5 max-sm:text-[38px]" />
          <div className="rounded-t-[40px] border-[9px] border-b-0 border-[#1A1A1A] bg-[#1A1A1A] shadow-[0_24px_48px_rgb(0_0_0/.22)]">
            <div className="relative overflow-hidden rounded-t-[31px] bg-bg">
              <span aria-hidden className="absolute left-1/2 top-2 z-10 h-[22px] w-[84px] -translate-x-1/2 rounded-full bg-[#1A1A1A]" />
              <img
                src="/screenshots/app-narrow.jpg"
                alt="Tela inicial do Vitraa com categorias, cupons e lojas da Região"
                width={585}
                height={1266}
                className="block aspect-[585/1000] w-full object-cover object-top"
              />
            </div>
          </div>
          <p className="mt-2 pb-3 text-center text-[11.5px] text-fg-2">Tela ilustrativa: números e lojas mudam ao vivo no app.</p>
        </div>
      </section>

      {/* vantagens */}
      <section className="mt-10">
        <h2 className="text-[20px] font-semibold text-ink sm:text-[22px]">Por que instalar</h2>
        <ul className="stagger mt-4 grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 lg:grid-cols-4">
          {PERKS.map(([emoji, title, text]) => (
            <li key={title} className="flex gap-3.5 rounded-[14px] bg-sunken p-4 min-[480px]:flex-col min-[480px]:gap-2">
              <Emoji char={emoji} className="shrink-0 text-[36px] drop-shadow-[0_6px_6px_rgb(0_0_0/.14)]" />
              <span className="grid gap-0.5">
                <b className="text-[15.5px] font-semibold text-ink">{title}</b>
                <span className="text-[14px] leading-snug text-fg-2">{text}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      {/* passo a passo por aparelho */}
      <section id="como-instalar" className="mt-10 scroll-mt-[calc(var(--site-header-h,72px)+16px)]">
        <h2 className="text-[20px] font-semibold text-ink sm:text-[22px]">Como instalar</h2>
        <p className="mb-4 mt-0.5 text-[14px] text-fg-2">Escolha seu aparelho. Já deixamos marcado o que você está usando.</p>
        <InstallGuide />
      </section>

      {/* dúvidas */}
      <section className="mt-10">
        <h2 className="text-[20px] font-semibold text-ink sm:text-[22px]">Dúvidas</h2>
        <div className="mt-3 divide-y divide-line overflow-hidden rounded-[20px] bg-card shadow-float">
          {faq(Boolean(play)).map(([q, a]) => (
            <details key={q} className="group">
              <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-4 text-[15px] font-medium text-ink transition-colors hover:bg-sunken [&::-webkit-details-marker]:hidden">
                <span className="min-w-0 flex-1">{q}</span>
                <ChevronRight className="size-5 shrink-0 text-fg-3 transition-transform duration-200 group-open:rotate-90" />
              </summary>
              <p className="px-4 pb-4 text-[14.5px] leading-relaxed text-fg-2">{a}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
