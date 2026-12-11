import type { Metadata } from "next";
import Link from "next/link";
import { findAuthToken } from "@/lib/tokens";
import { AuthHero } from "../../auth-hero";
import { ResetPasswordForm } from "../../auth-forms";

export const metadata: Metadata = { title: "Criar senha", robots: { index: false, follow: false } };

export default async function ResetPasswordPage({ params }: PageProps<"/redefinir-senha/[token]">) {
  const { token } = await params;
  const t = await findAuthToken(token);
  if (!t) {
    return (
      <>
        <AuthHero
          eyebrow="Link inválido"
          title="Este link não vale mais"
          text="Ele expirou ou já foi usado. Peça um novo para continuar."
          emoji="⏳"
          sparkA="🔗"
          sparkB="🔒"
        />
        <Link href="/esqueci-senha" className="grid h-12 place-items-center rounded-full bg-coral text-[15px] font-semibold text-white">
          Pedir um novo link
        </Link>
      </>
    );
  }
  const invite = t.type === "INVITE";
  const first = t.user.name.split(" ")[0];
  return (
    <>
      <AuthHero
        eyebrow={invite ? `Bem-vindo, ${first}` : "Quase lá"}
        title={invite ? "Crie sua senha de acesso" : "Crie uma nova senha"}
        text={
          invite
            ? `Sua loja já está no PedeRino. Defina uma senha para ${t.user.email} e entre no painel para receber pedidos.`
            : `Defina a nova senha da conta ${t.user.email}. Você entra em seguida.`
        }
        emoji={invite ? "🏪" : "🔑"}
        sparkA="✨"
        sparkB="🔒"
      />
      <ResetPasswordForm token={token} cta={invite ? "Criar senha e entrar" : "Salvar e entrar"} />
    </>
  );
}
