import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { enabledProviders } from "@/lib/oauth";
import { AuthCard, AuthHero, BusinessCard, SwitchRow } from "../auth-hero";
import { LoginForm } from "../auth-forms";
import { AuthChoices } from "../auth-choices";
import { AuthSheet, AuthWelcome } from "../auth-shell";
import { destination, safeNext } from "../safe-next";
import { SocialError } from "../social-buttons";

export const metadata: Metadata = { title: "Entrar" };

export default async function LoginPage(props: PageProps<"/entrar">) {
  const sp = await props.searchParams;
  const next = safeNext(sp.next) ?? undefined;
  const user = await getCurrentUser();
  if (user) redirect(destination(user.role, next ?? null));

  // veio do coração de uma loja: diz por que pedimos a conta
  const fav = sp.motivo === "favorito";
  const keep = (extra?: Record<string, string>) => {
    const params = new URLSearchParams();
    if (next) params.set("next", next);
    if (fav) params.set("motivo", "favorito");
    for (const [k, v] of Object.entries(extra ?? {})) params.set(k, v);
    return params.size ? `?${params}` : "";
  };
  const providers = enabledProviders();

  // 1º passo: boas-vindas com Apple, Google e e-mail. Sem provedores, vai direto ao e-mail.
  if (sp.com !== "email" && providers.length > 0) {
    return (
      <AuthWelcome
        title={fav ? "Entre para salvar essa loja" : "Que bom te ver"}
        text={
          fav
            ? "Seus favoritos ficam na conta, em qualquer aparelho. Depois voltamos para a loja."
            : "Lojas, pedidos e cupons do comércio da Região num só lugar."
        }
        notice={<SocialError code={sp.erro} dark />}
        switchRow={{ text: "Novo por aqui?", cta: "Criar conta grátis", href: `/cadastro${keep()}` }}
      >
        <AuthChoices providers={providers} next={next} emailHref={`/entrar${keep({ com: "email" })}`} />
      </AuthWelcome>
    );
  }

  return (
    <AuthSheet back={providers.length > 0 ? { href: `/entrar${keep()}`, label: "Outras formas de entrar" } : { href: "/", label: "Voltar ao início" }}>
      {fav ? (
        <AuthHero
          eyebrow="Salvar nos favoritos"
          title="Entre para guardar essa loja"
          text="Os favoritos ficam na sua conta: assim você acha suas lojas em qualquer aparelho. Depois de entrar, voltamos para onde você estava."
        />
      ) : (
        <AuthHero eyebrow="Com e-mail" title="Entre na sua conta" text="Use o e-mail e a senha que você cadastrou no Vitraa." />
      )}
      <AuthCard>
        <SocialError code={sp.erro} />
        <LoginForm next={next} />
      </AuthCard>
      <SwitchRow text="Novo por aqui?" cta="Criar conta grátis" href={`/cadastro${keep({ com: "email" })}`} />
      <BusinessCard text="Cadastre seu negócio e apareça pra toda a Região." />
    </AuthSheet>
  );
}
