import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { AuthCard, AuthHero, BusinessCard, SwitchRow } from "../auth-hero";
import { LoginForm } from "../auth-forms";
import { destination, safeNext } from "../safe-next";
import { SocialButtons, SocialError } from "../social-buttons";

export const metadata: Metadata = { title: "Entrar" };

export default async function LoginPage(props: PageProps<"/entrar">) {
  const sp = await props.searchParams;
  const next = safeNext(sp.next) ?? undefined;
  const user = await getCurrentUser();
  if (user) redirect(destination(user.role, next ?? null));

  // veio do coração de uma loja: diz por que pedimos a conta
  const fav = sp.motivo === "favorito";
  const params = new URLSearchParams();
  if (next) params.set("next", next);
  if (fav) params.set("motivo", "favorito");
  const signupHref = params.size ? `/cadastro?${params}` : "/cadastro";
  return (
    <>
      {fav ? (
        <AuthHero
          eyebrow="Salvar nos favoritos"
          title="Entre para guardar essa loja"
          text="Os favoritos ficam na sua conta: assim você acha suas lojas em qualquer aparelho. Depois de entrar, voltamos para onde você estava."
        />
      ) : (
        <AuthHero
          eyebrow="Que bom te ver"
          title="Entre na sua conta"
          text="Suas lojas favoritas, pedidos e cupons da cidade te esperando."
        />
      )}
      <AuthCard>
        <SocialError code={sp.erro} />
        <SocialButtons next={next} />
        <LoginForm next={next} />
      </AuthCard>
      <SwitchRow text="Novo por aqui?" cta="Criar conta grátis" href={signupHref} />
      <BusinessCard text="Cadastre seu negócio e apareça pra toda Rinópolis." />
    </>
  );
}
