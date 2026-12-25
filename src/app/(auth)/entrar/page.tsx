import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { enabledProviders } from "@/lib/oauth";
import { AuthCard, AuthHero, BusinessCard, SwitchRow } from "../auth-hero";
import { LoginForm } from "../auth-forms";
import { AuthChoices } from "../auth-choices";
import { AuthSheet, AuthWelcome } from "../auth-shell";
import { destination, safeNext } from "../safe-next";
import { authQuery, authReason, type AuthReason } from "../reason";
import { SocialError } from "../social-buttons";

export const metadata: Metadata = { title: "Entrar" };

/** boas-vindas conforme o motivo de pedir a conta (coração de uma loja, pedido feito sem conta) */
const WELCOME: Record<AuthReason | "padrao", { title: string; text: string }> = {
  padrao: { title: "Que bom te ver", text: "Lojas, pedidos e cupons do comércio da Região num só lugar." },
  favorito: { title: "Entre para salvar essa loja", text: "Seus favoritos ficam na conta, em qualquer aparelho. Depois voltamos para a loja." },
  pedido: { title: "Entre para guardar o pedido", text: "Seus pedidos ficam na conta, em qualquer aparelho. Depois é só confirmar." },
};
const HERO: Record<AuthReason | "padrao", { eyebrow: string; title: string; text: string }> = {
  padrao: { eyebrow: "Com e-mail", title: "Entre na sua conta", text: "Use o e-mail e a senha que você cadastrou no Vitraa." },
  favorito: {
    eyebrow: "Salvar nos favoritos",
    title: "Entre para guardar essa loja",
    text: "Os favoritos ficam na sua conta: assim você acha suas lojas em qualquer aparelho. Depois de entrar, voltamos para onde você estava.",
  },
  pedido: {
    eyebrow: "Guardar o pedido",
    title: "Entre para guardar o pedido",
    text: "O pedido fica na sua conta e você acompanha em qualquer aparelho. Depois de entrar, é só confirmar.",
  },
};

export default async function LoginPage(props: PageProps<"/entrar">) {
  const sp = await props.searchParams;
  const next = safeNext(sp.next) ?? undefined;
  const user = await getCurrentUser();
  if (user) redirect(destination(user.role, next ?? null));

  // veio do coração de uma loja ou de um pedido: diz por que pedimos a conta
  const reason = authReason(sp.motivo);
  const keep = (extra?: Record<string, string>) => authQuery({ next, reason }, extra);
  const providers = enabledProviders();

  // 1º passo: boas-vindas com Apple, Google e e-mail. Sem provedores, vai direto ao e-mail.
  if (sp.com !== "email" && providers.length > 0) {
    return (
      <AuthWelcome
        {...WELCOME[reason ?? "padrao"]}
        notice={<SocialError code={sp.erro} dark />}
        switchRow={{ text: "Novo por aqui?", cta: "Criar conta grátis", href: `/cadastro${keep()}` }}
      >
        <AuthChoices providers={providers} next={next} emailHref={`/entrar${keep({ com: "email" })}`} />
      </AuthWelcome>
    );
  }

  return (
    <AuthSheet back={providers.length > 0 ? { href: `/entrar${keep()}`, label: "Outras formas de entrar" } : { href: "/", label: "Voltar ao início" }}>
      <AuthHero {...HERO[reason ?? "padrao"]} />
      <AuthCard>
        <SocialError code={sp.erro} />
        <LoginForm next={next} />
      </AuthCard>
      <SwitchRow text="Novo por aqui?" cta="Criar conta grátis" href={`/cadastro${keep({ com: "email" })}`} />
      <BusinessCard text="Cadastre seu negócio e apareça pra toda a Região." />
    </AuthSheet>
  );
}
