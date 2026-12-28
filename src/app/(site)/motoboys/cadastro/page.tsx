import type { Metadata } from "next";
import { SignupPage } from "@/components/motoboy/signup-page";

export const metadata: Metadata = { title: "Cadastro de motoboy", robots: { index: false, follow: false } };
// a conferência automática começa no envio e roda depois da resposta (lib/courier/auto-check)
export const maxDuration = 300;

export default async function CourierSignupPage({ searchParams }: { searchParams: Promise<{ loja?: string | string[]; passo?: string | string[] }> }) {
  const { loja, passo } = await searchParams;
  return <SignupPage at="site" loja={loja} passo={passo} />;
}
