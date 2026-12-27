import type { Metadata } from "next";
import { SignupPage } from "@/components/motoboy/signup-page";

export const metadata: Metadata = { title: "Cadastro" };
// a conferência automática começa no envio e roda depois da resposta (lib/courier/auto-check)
export const maxDuration = 300;

/** O mesmo cadastro de /motoboys/cadastro, dentro do app. Não usa requireRider: quem chega aqui ainda não é entregador */
export default async function RiderSignupPage({ searchParams }: { searchParams: Promise<{ loja?: string | string[] }> }) {
  return <SignupPage at="app" loja={(await searchParams).loja} />;
}
