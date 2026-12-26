import type { Metadata } from "next";
import Link from "next/link";
import { findAuthToken } from "@/lib/tokens";
import { AuthCard, AuthHero } from "../../auth-hero";
import { ResetPasswordForm } from "../../auth-forms";
import { AuthSheet } from "../../auth-shell";

export const metadata: Metadata = { title: "Criar senha", robots: { index: false, follow: false } };

const BACK = { href: "/entrar?com=email", label: "Voltar para entrar" };

export default async function ResetPasswordPage({ params }: PageProps<"/redefinir-senha/[token]">) {
  const { token } = await params;
  const t = await findAuthToken(token);
  if (!t) {
    return (
      <AuthSheet back={BACK}>
        <AuthHero
          eyebrow="Link inválido"
          title="Este link não vale mais"
          text="Ele expirou ou já foi usado. Peça um novo para continuar."
        />
        <Link href="/esqueci-senha" className="grid h-[46px] place-items-center rounded-full bg-ink text-[15px] sm:h-[52px] sm:text-[16px] font-semibold text-on-ink">
          Pedir um novo link
        </Link>
      </AuthSheet>
    );
  }
  const invite = t.type === "INVITE";
  const first = t.user.name.split(" ")[0];
  return (
    <AuthSheet back={BACK}>
      <AuthHero
        eyebrow={invite ? `Bem-vindo, ${first}` : "Quase lá"}
        title={invite ? "Crie sua senha de acesso" : "Crie uma nova senha"}
        text={
          invite
            ? `Sua loja já está no Vitraa. Defina uma senha para ${t.user.email} e entre no painel para receber pedidos.`
            : `Defina a nova senha da conta ${t.user.email}. Você entra em seguida.`
        }
      />
      <AuthCard>
        <ResetPasswordForm token={token} cta={invite ? "Criar senha e entrar" : "Salvar e entrar"} />
      </AuthCard>
    </AuthSheet>
  );
}
