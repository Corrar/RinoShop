import type { Metadata } from "next";
import { ExternalLink, LogOut } from "lucide-react";
import { requireMerchant } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { publicStoreHref } from "@/lib/store-live";
import { date } from "@/lib/format";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/misc";
import { SubmitButton } from "@/components/ui/submit-button";
import { PasswordForm, ProfileForm } from "@/components/painel/account-forms";
import { CreatePasswordForm, DeleteAccountForm } from "@/app/(site)/perfil/profile-forms";
import Link from "next/link";
import { ERASED_BUYER_TEXT, ERASED_STORE_TEXT } from "@/lib/legal";
import { ClientsLeaving } from "@/components/painel/clients-leaving";
import { leavingLines } from "@/components/painel/courier/leaving";
import { db } from "@/lib/db";
import { storePending } from "@/lib/courier/queries-store";
import { ThemePicker } from "@/components/theme/theme-picker";
import { changePassword, logout, updateProfile } from "./actions";
import { logoutEverywhere } from "@/app/(auth)/actions";

export const metadata: Metadata = { title: "Minha conta" };

export default async function ContaPage() {
  const { user, store } = await requireMerchant();
  const [settings, pending, clients] = await Promise.all([getSettings(), storePending(user.id, new Date()), db.storeClient.count({ where: { storeId: store.id, light: false } })]);
  const leaving = leavingLines(pending);
  const publicHref = publicStoreHref(store);
  return (
    <div className="grid gap-6">
      <PageHeader eyebrow="Conta" emoji="💼" title="Minha conta" description={`Cliente Vitraa desde ${date(user.createdAt)}.`} />
      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <Card>
          <CardHeader>
            <CardTitle>Seus dados</CardTitle>
          </CardHeader>
          <CardBody>
            <ProfileForm user={user} action={updateProfile} />
          </CardBody>
        </Card>
        <div className="grid gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Senha</CardTitle>
            </CardHeader>
            <CardBody>
              {user.passwordSet ? <PasswordForm action={changePassword} /> : <CreatePasswordForm email={user.email} />}
            </CardBody>
          </Card>
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Sua loja</CardTitle>
                <p className="mt-1 text-[13px] text-fg-3">
                  Endereço público: <span className="font-medium text-ink">/loja/{store.slug}</span>
                </p>
              </div>
            </CardHeader>
            <CardBody className="flex flex-wrap gap-2">
              {publicHref ? (
                <ButtonLink href={publicHref} target="_blank" variant="outline">
                  Ver minha loja <ExternalLink className="size-3.5" />
                </ButtonLink>
              ) : (
                <p className="w-full text-[13.5px] leading-snug text-fg-2">A página abre quando a loja estiver no ar.</p>
              )}
              {settings.supportEmail && (
                <ButtonLink href={`mailto:${settings.supportEmail}`} variant="ghost">
                  Falar com o suporte
                </ButtonLink>
              )}
            </CardBody>
          </Card>
          <Card className="overflow-hidden">
            <ThemePicker />
          </Card>
          <form action={logout}>
            <SubmitButton variant="danger" size="lg" className="w-full" pendingText="Saindo…">
              <LogOut className="size-4" /> Sair da conta
            </SubmitButton>
          </form>
          <form action={logoutEverywhere} className="-mt-2 text-center">
            <SubmitButton variant="ghost" size="sm" pendingText="Saindo de todos…">
              Sair de todos os aparelhos
            </SubmitButton>
          </form>
          <Card id="excluir">
            <CardHeader>
              <div>
                <CardTitle>Excluir conta e loja</CardTitle>
                <p className="mt-1 text-[13px] text-fg-3">Veja o que sai e o que fica. Não dá para desfazer.</p>
              </div>
            </CardHeader>
            <CardBody className="grid gap-4">
              <ul className="grid gap-1.5 text-[13.5px] leading-relaxed text-fg-2">
                <li>· A loja sai do app e perde CNPJ/CPF, razão social, contatos e endereço.</li>
                <li>· Os pedidos ficam no caixa (relatórios).</li>
                <li>
                  · {ERASED_BUYER_TEXT}{" "}
                  <Link href="/privacidade#codigo" className="font-medium text-ink underline underline-offset-2">
                    Saiba mais
                  </Link>
                </li>
                <li>· {ERASED_STORE_TEXT}</li>
                <li>· Pedidos em andamento precisam ser concluídos ou cancelados antes.</li>
                <ClientsLeaving count={clients} />
                {leaving.map((line) => (
                  <li key={line} className="font-medium text-ink">· {line}</li>
                ))}
              </ul>
              {user.role === "MERCHANT" ? (
                <DeleteAccountForm hasPassword={user.passwordSet} withStore />
              ) : (
                <p className="text-[13.5px] text-fg-2">Conta de administrador não se exclui por aqui.</p>
              )}
              <p className="text-[12.5px] text-fg-3">
                Prefere pedir por e-mail? Veja{" "}
                <Link href="/excluir-conta" className="font-medium text-ink underline underline-offset-2">
                  como excluir sua conta
                </Link>
                .
              </p>
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}
