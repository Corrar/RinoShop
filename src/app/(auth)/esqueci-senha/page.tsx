import { connection } from "next/server";
import { AuthSheet } from "../auth-shell";
import type { Metadata } from "next";
import { Mail } from "lucide-react";
import { AuthCard, AuthHero, SwitchRow } from "../auth-hero";
import { ForgotPasswordFlow } from "../forgot-flow";
import { emailEnabled } from "@/lib/email";
import { getSettings } from "@/lib/settings";
import { buttonClass } from "@/components/ui/button";
import { WhatsAppIcon } from "@/components/site/icons";
import { whatsappLink } from "@/lib/utils";

export const metadata: Metadata = { title: "Esqueci minha senha", robots: { index: false } };

export default async function ForgotPasswordPage() {
  // dinâmica: o HTML precisa do nonce da CSP desta resposta
  await connection();
  const byEmail = emailEnabled();
  const s = await getSettings();
  const wa = whatsappLink(
    s.supportPhone,
    byEmail
      ? `Oi! Não consigo acessar o e-mail da minha conta na ${s.platformName} para trocar a senha. Meu e-mail de cadastro é: `
      : `Oi! Esqueci a senha da minha conta na ${s.platformName}. Meu e-mail de cadastro é: `,
  );
  const mail = s.supportEmail ? `mailto:${s.supportEmail}?subject=${encodeURIComponent(`Esqueci minha senha · ${s.platformName}`)}` : null;
  return (
    <AuthSheet back={{ href: "/entrar?com=email", label: "Voltar para entrar" }}>
      {byEmail ? (
        <ForgotPasswordFlow />
      ) : (
        <>
          <AuthHero
            eyebrow="Acontece"
            title="Esqueceu a senha?"
            text="Fale com o suporte e mande o e-mail da sua conta. Você recebe um link seguro para criar uma nova senha."
          />
          <AuthCard>
            <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
              {wa && (
                <a href={wa} target="_blank" rel="noopener noreferrer" className={buttonClass("ink", "lg", "h-[46px]! w-full text-[15px]! font-semibold sm:h-[52px]! sm:text-[16px]!")}>
                  <WhatsAppIcon className="size-5 shrink-0" /> <span className="truncate max-[399px]:hidden">Chamar o suporte no WhatsApp</span>
                  <span className="truncate min-[400px]:hidden">Suporte no WhatsApp</span>
                </a>
              )}
              {mail && (
                <a href={mail} className={buttonClass(wa ? "outline" : "ink", "lg", "h-[46px]! w-full text-[15px]! font-semibold sm:h-[52px]! sm:text-[16px]!")}>
                  <Mail className="size-5 shrink-0" /> <span className="truncate max-[399px]:hidden">Escrever para {s?.supportEmail}</span>
                  <span className="truncate min-[400px]:hidden">Mandar um e-mail</span>
                </a>
              )}
              {!wa && !mail && (
                <p className="text-[14px] leading-relaxed text-fg-2">
                  Peça ajuda para a loja onde você comprou ou tente de novo mais tarde: o suporte do app ainda está sendo configurado.
                </p>
              )}
              <p className="text-[12.5px] leading-relaxed text-fg-3">O link vale por 2 horas e só funciona uma vez. Ninguém do suporte pede a sua senha.</p>
            </div>
          </AuthCard>
        </>
      )}
      <SwitchRow text="Lembrou a senha?" cta="Voltar para entrar" href="/entrar?com=email" />
      {byEmail && wa && (
        <a
          href={wa}
          target="_blank"
          rel="noopener noreferrer"
          className="group mt-6 flex items-center justify-between gap-4 border-t border-line-2 pt-4 sm:mt-10 sm:pt-5"
        >
          <span className="grid min-w-0 gap-0.5">
            <b className="text-[14px] font-semibold tracking-[-0.01em] text-ink sm:text-[15.5px]">Sem acesso a esse e-mail?</b>
            <span className="text-[12.5px] leading-snug text-fg-2 sm:text-[13.5px]">O suporte te ajuda pelo WhatsApp a recuperar a conta.</span>
          </span>
          <span className="grid size-9 shrink-0 sm:size-11 place-items-center rounded-full bg-ink text-on-ink transition-transform group-hover:translate-x-0.5">
            <WhatsAppIcon className="size-[18px]" />
          </span>
        </a>
      )}
    </AuthSheet>
  );
}
