import type { Metadata } from "next";
import { AuthSheet } from "../auth-shell";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { AuthCard, AuthHero } from "../auth-hero";
import { setupTokenConfigured } from "./actions";
import { ClaimAdminForm } from "./form";

export const metadata: Metadata = { title: "Ativar administrador", robots: { index: false } };

export default async function ClaimAdminPage() {
  const user = await requireUser(undefined, "/ativar-admin");
  if (user.role === "ADMIN") redirect("/admin");
  const [admins, configured] = await Promise.all([
    db.user.count({ where: { role: "ADMIN", active: true } }),
    setupTokenConfigured(),
  ]);

  return (
    <AuthSheet back={{ href: "/", label: "Voltar ao início" }}>
      <AuthHero
        eyebrow="Primeiro acesso"
        title="Ativar administrador"
        text={`Você entrou como ${user.email}. Digite o código de ativação para virar o administrador do Vitraa.`}
      />
      <AuthCard>
        {admins > 0 ? (
          <p className="text-[14.5px] leading-relaxed text-fg-2">
            Este sistema já tem um administrador. Para ganhar acesso, peça para ele te nomear em{" "}
            <b className="text-ink">Admin → Usuários</b>.
          </p>
        ) : !configured ? (
          <p className="text-[14.5px] leading-relaxed text-fg-2">
            A ativação não está configurada. Nas variáveis de ambiente do servidor (Vercel ou Render), crie a variável{" "}
            <code className="rounded bg-sunken px-1.5 py-0.5 text-[13px] text-ink">ADMIN_SETUP_TOKEN</code> com um código longo
            (pelo menos 24 caracteres), espere o deploy e volte aqui.
          </p>
        ) : (
          <ClaimAdminForm />
        )}
      </AuthCard>
    </AuthSheet>
  );
}
