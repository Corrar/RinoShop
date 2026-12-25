import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { enabledProviders } from "@/lib/oauth";
import { AuthCard, AuthHero, BusinessCard, SwitchRow } from "../auth-hero";
import { SignupForm } from "../auth-forms";
import { AuthChoices } from "../auth-choices";
import { AuthSheet, AuthWelcome } from "../auth-shell";
import { safeNext } from "../safe-next";
import { authQuery, authReason, type AuthReason } from "../reason";

export const metadata: Metadata = { title: "Criar conta" };

/** por que pedimos a conta: o coração de uma loja ou um pedido feito sem conta */
const COPY: Record<AuthReason | "padrao", { welcome: string; short: string; title: string; text: string }> = {
  padrao: {
    welcome: "Crie sua conta grátis",
    short: "Leva menos de um minuto. Sem cartão e sem spam.",
    title: "Crie sua conta",
    text: "Leva menos de um minuto e já dá para pedir, salvar lojas e usar cupons.",
  },
  favorito: {
    welcome: "Crie sua conta e salve a loja",
    short: "Leva menos de um minuto. Sem cartão e sem spam.",
    title: "Crie sua conta e salve a loja",
    text: "Leva menos de um minuto. Com a conta, seus favoritos ficam guardados e você volta direto para a loja.",
  },
  pedido: {
    welcome: "Crie sua conta e guarde o pedido",
    short: "Leva menos de um minuto. Depois é só confirmar para o pedido ficar na conta.",
    title: "Crie sua conta e guarde o pedido",
    text: "Com a conta você vê seus pedidos em qualquer aparelho, pede de novo com facilidade e salva suas lojas favoritas. No fim, é só confirmar para guardar o pedido.",
  },
};

export default async function SignupPage(props: PageProps<"/cadastro">) {
  const sp = await props.searchParams;
  const next = safeNext(sp.next) ?? undefined;
  if (await getCurrentUser()) redirect(next ?? "/");

  const reason = authReason(sp.motivo);
  const keep = (extra?: Record<string, string>) => authQuery({ next, reason }, extra);
  const copy = COPY[reason ?? "padrao"];
  const providers = enabledProviders();

  if (sp.com !== "email" && providers.length > 0) {
    return (
      <AuthWelcome
        title={copy.welcome}
        text={copy.short}
        switchRow={{ text: "Já tem conta?", cta: "Entrar", href: `/entrar${keep()}` }}
      >
        <AuthChoices
          providers={providers}
          next={next}
          emailHref={`/cadastro${keep({ com: "email" })}`}
          emailLabel="Cadastrar com e-mail"
        />
      </AuthWelcome>
    );
  }

  return (
    <AuthSheet back={providers.length > 0 ? { href: `/cadastro${keep()}`, label: "Outras formas de cadastrar" } : { href: "/", label: "Voltar ao início" }}>
      <AuthHero
        eyebrow="Grátis e rapidinho"
        title={copy.title}
        text={copy.text}
        tags={["Grátis", "Sem cartão", "Sem spam"]}
      />

      <AuthCard>
        <SignupForm next={next} fromOrder={reason === "pedido"} />
        <p className="mt-4 text-center text-[12.5px] leading-snug text-fg-2">
          Ao criar a conta você concorda com os{" "}
          <Link href="/termos" className="font-medium text-ink underline underline-offset-2">
            termos de uso
          </Link>{" "}
          e a{" "}
          <Link href="/privacidade" className="font-medium text-ink underline underline-offset-2">
            política de privacidade
          </Link>
          .
        </p>
      </AuthCard>
      <SwitchRow text="Já tem conta?" cta="Entrar" href={`/entrar${keep({ com: "email" })}`} />

      <BusinessCard text="Página própria, cupons e pedidos pelo app." />
    </AuthSheet>
  );
}
