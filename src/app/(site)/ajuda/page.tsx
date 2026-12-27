import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ChevronDown, Mail } from "lucide-react";
import { WhatsAppIcon } from "@/components/site/icons";
import { network } from "@/lib/courier/gate";
import { emailEnabled } from "@/lib/email";
import { walletEnabled, walletPublic } from "@/lib/google-wallet";
import { helpFaq, helpFaqJsonLd } from "@/lib/help";
import { jsonLdText } from "@/lib/seo";
import { getSettings } from "@/lib/settings";
import { SUPPORT_INBOX } from "@/lib/support-inbox/resend";
import { whatsappLink } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Ajuda e suporte",
  description: "Tire suas dúvidas sobre pedidos, pagamento, entrega, cupons e cartão fidelidade no Vitraa, ou fale com o atendimento.",
  alternates: { canonical: "/ajuda" },
};

const phoneText = (d: string) => d.replace(/^(\d{2})(\d{4,5})(\d{4})$/, "($1) $2-$3");

/**
 * Central de ajuda pública (sem login): contatos do suporte e perguntas frequentes.
 * Também é a "URL de suporte ao cliente" do perfil do Vitraa no Google Pay & Wallet Console.
 */
export default async function HelpPage() {
  const [s, net] = await Promise.all([getSettings(), network()]);
  const app = s.platformName;
  const sections = helpFaq({ platformName: app, billingEnabled: s.billingEnabled, walletEnabled: walletEnabled() && walletPublic(), emailEnabled: emailEnabled(), courierNetwork: net.mode !== "OFF" });
  const wa = whatsappLink(s.supportPhone, `Olá! Preciso de ajuda com o ${app}.`);
  const email = SUPPORT_INBOX();

  return (
    <article className="mx-auto max-w-[760px] px-4 pb-14 pt-6 sm:px-6 md:pt-10">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdText(helpFaqJsonLd(sections)) }} />

      <header>
        <p className="text-[13px] font-semibold uppercase tracking-[0.08em] text-coral">Ajuda e suporte</p>
        <h1 className="mt-1 text-[30px] font-semibold leading-tight tracking-[-0.03em] text-ink md:text-[38px]">Como podemos ajudar?</h1>
        <p className="mt-2 max-w-[560px] text-[15px] leading-relaxed text-fg-2">
          Veja as respostas para as dúvidas mais comuns. Se não achar o que procura, fale com o atendimento do {app}.
        </p>
      </header>

      {/* CONTATOS */}
      <section aria-labelledby="contato" className="mt-7">
        <h2 id="contato" className="sr-only">
          Fale com a gente
        </h2>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2">
          {wa && (
            <a
              href={wa}
              target="_blank"
              rel="noopener"
              className="group flex items-center gap-3.5 rounded-[16px] border border-line-2 bg-card p-4 transition-colors hover:border-fg-3/60"
            >
              <span className="grid size-11 shrink-0 place-items-center rounded-full bg-[#25D366]/12">
                <WhatsAppIcon className="size-[22px] text-[#1da851]" />
              </span>
              <span className="min-w-0 flex-1">
                <b className="block text-[15px] font-semibold text-ink">WhatsApp</b>
                <span className="block truncate text-[13.5px] tabular-nums text-fg-2">{phoneText(s.supportPhone.replace(/\D/g, ""))}</span>
              </span>
              <ArrowRight className="size-4 shrink-0 text-fg-3 transition-transform group-hover:translate-x-0.5" aria-hidden />
            </a>
          )}
          <a
            href={`mailto:${email}?subject=${encodeURIComponent(`Ajuda com o ${app}`)}`}
            className="group flex items-center gap-3.5 rounded-[16px] border border-line-2 bg-card p-4 transition-colors hover:border-fg-3/60"
          >
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-sunken">
              <Mail className="size-[20px] text-ink" strokeWidth={2} />
            </span>
            <span className="min-w-0 flex-1">
              <b className="block text-[15px] font-semibold text-ink">E-mail</b>
              <span className="block text-[13.5px] text-fg-2 [overflow-wrap:anywhere]">{email}</span>
            </span>
            <ArrowRight className="size-4 shrink-0 text-fg-3 transition-transform group-hover:translate-x-0.5" aria-hidden />
          </a>
        </div>
        <p className="mt-3 text-[13px] leading-relaxed text-fg-2">
          Dúvida sobre um pedido (atraso, troca, item em falta)? O jeito mais rápido é falar com a loja pelo WhatsApp que aparece na
          tela do pedido.
        </p>
      </section>

      {/* ATALHOS */}
      <nav aria-label="Assuntos" className="no-scrollbar -mx-4 mt-8 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
        {sections.map((sec) => (
          // Link com replace: a âncora comum deixa no histórico uma entrada que o Next não sabe voltar
          <Link
            key={sec.id}
            href={`#${sec.id}`}
            replace
            className="inline-flex h-10 shrink-0 items-center rounded-full border border-line-2 bg-card px-4 text-[14px] font-medium text-fg transition-colors hover:border-fg-3/60"
          >
            {sec.title}
          </Link>
        ))}
      </nav>

      {/* PERGUNTAS */}
      <div className="mt-6 grid gap-9">
        {sections.map((sec) => (
          <section key={sec.id} id={sec.id} aria-labelledby={`${sec.id}-titulo`} className="scroll-mt-24">
            <h2 id={`${sec.id}-titulo`} className="text-[19px] font-semibold tracking-[-0.01em] text-ink">
              {sec.title}
            </h2>
            <div className="mt-3 divide-y divide-line overflow-hidden rounded-[16px] border border-line-2 bg-card">
              {sec.items.map((item) => (
                <details key={item.q} className="group">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-4 py-4 text-[15px] font-medium text-ink transition-colors hover:bg-hover sm:px-5 [&::-webkit-details-marker]:hidden">
                    {item.q}
                    <ChevronDown className="size-[18px] shrink-0 text-fg-3 transition-transform duration-200 group-open:rotate-180" aria-hidden />
                  </summary>
                  <div className="px-4 pb-4 text-[14.5px] leading-relaxed text-fg-2 sm:px-5">
                    <p>{item.a}</p>
                    {item.link && (
                      <Link href={item.link.href} className="mt-2.5 inline-flex items-center gap-1 font-semibold text-ink underline-offset-4 hover:underline">
                        {item.link.label}
                        <ArrowRight className="size-3.5" aria-hidden />
                      </Link>
                    )}
                  </div>
                </details>
              ))}
            </div>
          </section>
        ))}
      </div>

      {/* NÃO ACHOU */}
      <section className="mt-10 rounded-[18px] theme-ink bg-ink px-5 py-6 text-on-ink sm:px-7">
        <h2 className="text-[19px] font-semibold">Não achou sua resposta?</h2>
        <p className="mt-1 text-[14.5px] leading-relaxed text-white/75">Conte o que aconteceu que o atendimento do {app} responde.</p>
        <div className="mt-4 flex flex-wrap gap-2.5">
          {wa && (
            <a href={wa} target="_blank" rel="noopener" className="inline-flex h-11 items-center gap-2 rounded-full bg-white px-5 text-[14.5px] font-semibold text-ink transition-colors hover:bg-white/90">
              <WhatsAppIcon className="size-[18px] text-[#1da851]" /> Chamar no WhatsApp
            </a>
          )}
          <a
            href={`mailto:${email}?subject=${encodeURIComponent(`Ajuda com o ${app}`)}`}
            className="inline-flex h-11 items-center gap-2 rounded-full border border-white/25 px-5 text-[14.5px] font-semibold text-white transition-colors hover:bg-white/10"
          >
            <Mail className="size-[18px]" /> Mandar e-mail
          </a>
        </div>
      </section>

      <p className="mt-6 text-center text-[13px] text-fg-2">
        Leia também os{" "}
        <Link href="/termos" className="underline underline-offset-2 hover:text-ink">
          termos de uso
        </Link>{" "}
        e a{" "}
        <Link href="/privacidade" className="underline underline-offset-2 hover:text-ink">
          política de privacidade
        </Link>
        .
      </p>
    </article>
  );
}
