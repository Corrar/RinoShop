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

export const metadata: Metadata = { title: "Criar conta" };

export default async function SignupPage(props: PageProps<"/cadastro">) {
  const sp = await props.searchParams;
  const next = safeNext(sp.next) ?? undefined;
  if (await getCurrentUser()) redirect(next ?? "/");

  const fav = sp.motivo === "favorito";
  const keep = (extra?: Record<string, string>) => {
    const params = new URLSearchParams();
    if (next) params.set("next", next);
    if (fav) params.set("motivo", "favorito");
    for (const [k, v] of Object.entries(extra ?? {})) params.set(k, v);
    return params.size ? `?${params}` : "";
  };
  const providers = enabledProviders();

  if (sp.com !== "email" && providers.length > 0) {
    return (
      <AuthWelcome
        title={fav ? "Crie sua conta e salve a loja" : "Crie sua conta grátis"}
        text="Leva menos de um minuto. Sem cartão e sem spam."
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
        title={fav ? "Crie sua conta e salve a loja" : "Crie sua conta"}
        text={
          fav
            ? "Leva menos de um minuto. Com a conta, seus favoritos ficam guardados e você volta direto para a loja."
            : "Leva menos de um minuto e já dá para pedir, salvar lojas e usar cupons."
        }
        tags={["Grátis", "Sem cartão", "Sem spam"]}
      />

      <AuthCard>
        <SignupForm next={next} />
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
