import { connection } from "next/server";
import type { Metadata } from "next";
import Link from "next/link";
import { AuthCard, AuthHero } from "../auth-hero";
import { ForgotPasswordForm } from "../auth-forms";

export const metadata: Metadata = { title: "Esqueci minha senha", robots: { index: false } };

export default async function ForgotPasswordPage() {
  // dinâmica: o HTML precisa do nonce da CSP desta resposta
  await connection();
  return (
    <>
      <AuthHero
        eyebrow="Acontece"
        title="Esqueceu a senha?"
        text="Informe o e-mail da sua conta e enviamos um link seguro para criar uma nova."
      />
      <AuthCard>
        <ForgotPasswordForm />
      </AuthCard>
      <p className="mt-5 text-center text-[13.5px] text-fg-2">
        Lembrou?{" "}
        <Link href="/entrar" className="font-semibold text-coral hover:underline">
          Voltar para entrar
        </Link>
      </p>
    </>
  );
}
