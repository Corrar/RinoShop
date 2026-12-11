import type { Metadata } from "next";
import Link from "next/link";
import { AuthHero } from "../auth-hero";
import { ForgotPasswordForm } from "../auth-forms";

export const metadata: Metadata = { title: "Esqueci minha senha", robots: { index: false } };

export default function ForgotPasswordPage() {
  return (
    <>
      <AuthHero
        eyebrow="Acontece"
        title="Esqueceu a senha?"
        text="Informe o e-mail da sua conta e enviamos um link seguro para criar uma nova."
        emoji="🔑"
        sparkA="✉️"
        sparkB="🔒"
      />
      <ForgotPasswordForm />
      <p className="text-center text-[13.5px] text-fg-2">
        Lembrou?{" "}
        <Link href="/entrar" className="font-semibold text-coral hover:underline">
          Voltar para entrar
        </Link>
      </p>
    </>
  );
}
