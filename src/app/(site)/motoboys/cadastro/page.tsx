import type { Metadata } from "next";
import { SignupPage } from "@/components/motoboy/signup-page";

export const metadata: Metadata = { title: "Cadastro de motoboy", robots: { index: false, follow: false } };
// a conferência automática começa no envio e roda depois da resposta (lib/courier/auto-check)
export const maxDuration = 300;

export default async function CourierSignupPage({ searchParams }: { searchParams: Promise<{ loja?: string | string[] }> }) {
  return <SignupPage at="site" loja={(await searchParams).loja} />;
}
