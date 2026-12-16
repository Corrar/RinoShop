import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { isManualPayments, isMockPayments, pixReference, safeGetCharge } from "@/lib/payments";
import { ButtonLink } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/misc";
import { Banner } from "@/components/painel/status-banner";
import { PixPayment } from "@/components/painel/pix-payment";
import { cancelPayment, confirmPayment, renewCharge } from "../actions";
import { isAndroidApp } from "@/lib/app-mode-server";
import { AppUnavailable } from "@/components/painel/app-unavailable";

export const metadata: Metadata = { title: "Pagamento" };

export default async function PagamentoPage({ params }: PageProps<"/painel/pagamento/[id]">) {
  const { id } = await params;
  const { store } = await requireMerchant();
  const tx = await db.transaction.findFirst({ where: { id, storeId: store.id } });
  if (!tx) notFound();
  const back = tx.type === "SUBSCRIPTION" ? "/painel/plano" : "/painel/destaques";
  if (tx.status === "PAID") redirect(`${back}?pago=1`);

  // app da Play Store: nada de PIX aqui dentro (ver lib/app-mode.ts)
  if (await isAndroidApp()) {
    return (
      <div className="grid gap-6">
        <PageHeader
          eyebrow={tx.type === "SUBSCRIPTION" ? "Plano" : "Destaques"}
          title="Pagamento"
          actions={
            <ButtonLink href={back} variant="ghost">
              <ArrowLeft className="size-4" /> Voltar
            </ButtonLink>
          }
        />
        <AppUnavailable what={tx.type === "SUBSCRIPTION" ? "seu plano" : "seus destaques"} />
      </div>
    );
  }

  const { charge, error } =
    tx.status === "PENDING" && tx.externalId ? await safeGetCharge(tx.externalId) : { charge: null, error: null };

  return (
    <div className="grid gap-6">
      <PageHeader
        eyebrow={tx.type === "SUBSCRIPTION" ? "Plano" : "Destaques"}
        title="Finalize o pagamento"
        description="Pague com PIX pelo app do seu banco. Assim que confirmarmos, avisamos aqui."
        actions={
          <ButtonLink href={back} variant="ghost">
            <ArrowLeft className="size-4" /> Voltar
          </ButtonLink>
        }
      />
      {error ? (
        <Banner tone="danger" title="Pagamento indisponível no momento">
          {error} Seu pedido continua guardado — volte aqui mais tarde.
        </Banner>
      ) : !charge ? (
        <Banner tone="danger" title="Esta cobrança não está mais disponível">
          Ela foi cancelada ou expirou. Volte e faça um novo pedido quando quiser.
        </Banner>
      ) : (
        <PixPayment
          amount={tx.amount}
          description={tx.description}
          pixCopyPaste={charge.pixCopyPaste}
          qrCodeSvg={charge.qrCodeSvg}
          expiresAt={charge.expiresAt.toISOString()}
          // eslint-disable-next-line react-hooks/purity
          serverNow={Date.now()}
          isMock={isMockPayments()}
          isManual={isManualPayments()}
          claimedAt={tx.claimedAt?.toISOString() ?? null}
          reference={pixReference(tx.id)}
          confirmAction={confirmPayment.bind(null, tx.id)}
          renewAction={renewCharge.bind(null, tx.id)}
          cancelAction={cancelPayment.bind(null, tx.id)}
        />
      )}
    </div>
  );
}
