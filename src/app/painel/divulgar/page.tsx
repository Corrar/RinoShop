/* eslint-disable @next/next/no-img-element */
import type { Metadata } from "next";
import Link from "next/link";
import { OPEN_REVIEW_PREFIX } from "@/lib/open-review";
import { Download, Printer, QrCode, RefreshCw, Star } from "lucide-react";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { isGarageOnly } from "@/lib/queries/vehicles";
import { KIT_PIECES, cardDisplayUrl, cardShareText, cardUrl, kitCopy, kitDisplayUrl, kitShareText, kitUrl, whatsappShareUrl } from "@/lib/promo-kit";
import { isListOnly, storeTakesAppOrders } from "@/lib/queries/app-orders";
import { getKitCard } from "@/lib/queries/kit-card";
import { siteUrl } from "@/lib/site";
import { cn } from "@/lib/utils";
import { storeKindOf } from "@/lib/verticals";
import { BigHeader } from "@/components/painel/surface";
import { PromoKitShare } from "@/components/painel/promo-kit-share";
import { ActionButton } from "@/components/painel/confirm-button";
import { renewReviewCode } from "./actions";

export const metadata: Metadata = { title: "Divulgar" };

const DAYS = 30;

export default async function DivulgarPage() {
  const { store } = await requireMerchant();
  const kind = storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices });
  const base = siteUrl();
  const url = kitUrl(base, store.slug);
  const since = new Date();
  since.setDate(since.getDate() - DAYS);
  const visits = await db.storeEvent.count({ where: { storeId: store.id, type: "VIEW", source: "QR", createdAt: { gte: since } } });
  const garage = await isGarageOnly(store);
  const [onRequest, takesOrders, card] = await Promise.all([isListOnly(store), storeTakesAppOrders(store.id), getKitCard(store)]);
  const copy = kitCopy(kind, garage, onRequest);
  const pieces = KIT_PIECES.filter((p) => p.id === "cartaz" || p.id === "status");
  const reviewPiece = KIT_PIECES.find((p) => p.id === "avaliacao")!;
  const byQr = await db.review.count({ where: { storeId: store.id, visitKey: { not: null }, NOT: { visitKey: { startsWith: OPEN_REVIEW_PREFIX } }, hiddenAt: null } });
  const cardPiece = KIT_PIECES.find((p) => p.id === "fidelidade")!;
  const active = store.status === "ACTIVE";

  return (
    <div className="grid gap-6 sm:gap-8">
      <BigHeader
        eyebrow="Atrair clientes"
        title="Divulgue sua loja"
        description="Peças prontas com o QR code da sua loja. Imprima o cartaz, poste a imagem no status e mande o link para os clientes."
      />

      {!active && (
        <p className="rounded-[18px] bg-amber/15 px-4 py-3 text-[13.5px] leading-snug text-fg">
          Sua loja não está no ar agora. Você já pode baixar as peças, mas o QR code só abre a loja quando ela estiver ativa.
        </p>
      )}

      <section className="flex items-center gap-4 rounded-[28px] bg-card p-5 shadow-float sm:p-6" aria-label="Resultado do kit">
        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-sunken text-ink [&_svg]:size-6">
          <QrCode />
        </span>
        {visits > 0 ? (
          <div>
            <p className="text-[28px] font-bold leading-none tracking-[-0.02em] text-ink tabular-nums">{visits}</p>
            <p className="mt-1 text-[13.5px] text-fg-2">
              {visits === 1 ? "visita veio" : "visitas vieram"} do cartaz, da imagem ou do link nos últimos {DAYS} dias (contando os seus testes)
            </p>
          </div>
        ) : (
          <div>
            <p className="text-[15.5px] font-semibold text-ink">Ainda nenhuma visita pelo kit</p>
            <p className="mt-0.5 text-[13.5px] text-fg-2">Imprima o cartaz e poste a imagem para começar. As visitas aparecem aqui.</p>
          </div>
        )}
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        {pieces.map((p) => (
          <section key={p.id} className="grid content-start gap-4 rounded-[28px] bg-card p-5 shadow-float sm:p-6">
            <div>
              <h2 className="text-[18px] font-bold tracking-[-0.01em] text-ink">{p.label}</h2>
              <p className="mt-0.5 text-[13.5px] leading-snug text-fg-2">{p.hint}</p>
            </div>
            <div className="grid place-items-center rounded-[20px] bg-sunken p-4">
              <img
                src={`/api/painel/kit/${p.id}`}
                width={p.width}
                height={p.height}
                alt={`${p.label} de ${store.name}: “${copy.title}”, com o QR code da loja`}
                loading="lazy"
                className="h-auto max-h-[460px] w-auto max-w-full rounded-[10px] shadow-pop"
              />
            </div>
            <a
              href={`/api/painel/kit/${p.id}?baixar=1`}
              download
              className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-ink px-5 text-[14.5px] font-semibold text-on-ink"
            >
              <Download className="size-4" /> Baixar {p.id === "cartaz" ? "cartaz" : "imagem"}
            </a>
            {p.id === "cartaz" && <PrintLink piece="cartaz" />}
          </section>
        ))}
      </div>

      <section id="avaliacao" className="grid scroll-mt-24 gap-4 rounded-[28px] bg-card p-5 shadow-float sm:p-6">
        <div>
          <h2 className="text-[18px] font-bold tracking-[-0.01em] text-ink">{reviewPiece.label}</h2>
          <p className="mt-0.5 text-[13.5px] leading-snug text-fg-2">{reviewPiece.hint}</p>
        </div>
        {byQr > 0 && (
          <p className="flex items-center gap-2 text-[14px] text-fg">
            <Star className="size-4 shrink-0 fill-amber text-amber" aria-hidden />
            <span>
              <b className="font-semibold text-ink">{byQr}</b> {byQr === 1 ? "avaliação veio" : "avaliações vieram"} deste QR code.{" "}
              <Link href="/painel/avaliacoes" className="font-medium text-ink underline underline-offset-2">
                Ver
              </Link>
            </span>
          </p>
        )}
        <div className="grid place-items-center rounded-[20px] bg-sunken p-4">
          <img
            // código trocado: endereço novo, para a prévia não ficar com o antigo
            src={`/api/painel/kit/${reviewPiece.id}?v=${store.reviewCode?.slice(0, 3) ?? 0}`}
            width={reviewPiece.width}
            height={reviewPiece.height}
            alt={`${reviewPiece.label} de ${store.name}: “Como foi hoje?”, com o QR code que abre a avaliação`}
            loading="lazy"
            className="h-auto max-h-[460px] w-auto max-w-full rounded-[10px] shadow-pop"
          />
        </div>
        <PrintLink piece="avaliacao" main />
        <a
          href={`/api/painel/kit/${reviewPiece.id}?baixar=1`}
          download
          className="inline-flex h-12 items-center justify-center gap-2 rounded-full border-[1.5px] border-line-2 px-5 text-[14.5px] font-semibold text-ink hover:border-ink"
        >
          <Download className="size-4" /> Baixar cartaz
        </a>
        <ul className="grid gap-1.5 text-[13px] leading-snug text-fg-2">
          <li>Cada conta avalia uma vez por este QR code. Se escanear de novo, muda a nota que já deu.</li>
          <li>Na página da loja ela aparece como “Avaliou na loja”. Você e sua equipe não podem avaliar.</li>
          <li>Deixe o cartaz só dentro da loja. Se alguém usar o código de fora, troque: os cartazes antigos param de funcionar.</li>
        </ul>
        <ActionButton action={renewReviewCode} confirm="Trocar o código? Os cartazes de avaliação já impressos param de funcionar." className="justify-self-start">
          <RefreshCw className="size-4" /> Trocar o código
        </ActionButton>
      </section>

      <section id="fidelidade" className="grid scroll-mt-24 gap-4 rounded-[28px] bg-card p-5 shadow-float sm:p-6">
        <div>
          <h2 className="text-[18px] font-bold tracking-[-0.01em] text-ink">{cardPiece.label}</h2>
          <p className="mt-0.5 text-[13.5px] leading-snug text-fg-2">{cardPiece.hint}</p>
        </div>
        {card ? (
          <>
            <div className="grid place-items-center rounded-[20px] bg-sunken p-4">
              <img
                src={`/api/painel/kit/${cardPiece.id}`}
                width={cardPiece.width}
                height={cardPiece.height}
                alt={`${cardPiece.label} de ${store.name}: ${card.every}, ganhe ${card.prize}`}
                loading="lazy"
                className="h-auto max-h-[460px] w-auto max-w-full rounded-[10px] shadow-pop"
              />
            </div>
            <a
              href={`/api/painel/kit/${cardPiece.id}?baixar=1`}
              download
              className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-ink px-5 text-[14.5px] font-semibold text-on-ink"
            >
              <Download className="size-4" /> Baixar cartaz do cartão
            </a>
            <PrintLink piece="fidelidade" />
            <p className="text-[13px] leading-snug text-fg-2">Mudou o prêmio ou a quantidade de selos? Baixe e imprima de novo: o cartaz mostra a regra de hoje.</p>
            <PromoKitShare label="Link do cartão fidelidade" url={cardUrl(base, store.slug)} display={cardDisplayUrl(base, store.slug)} whatsappHref={whatsappShareUrl(cardShareText(store.name, card, cardUrl(base, store.slug)))} />
          </>
        ) : (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-[20px] bg-sunken p-4">
            <p className="min-w-0 flex-1 basis-[220px] text-[14px] leading-snug text-fg">
              {!takesOrders
                ? "Sua loja ainda não recebe pedidos pelo app, então ninguém consegue juntar selos. Cadastre produtos ou ofertas antes."
                : store.loyaltyEnabled ? "O produto do prêmio está fora do ar. Escolha outro para gerar o cartaz." : "Ligue o cartão fidelidade e o cartaz aparece aqui, já com o seu prêmio."}
            </p>
            <Link href={takesOrders ? "/painel/fidelidade" : "/painel/produtos/novo"} className="inline-flex h-11 items-center rounded-full bg-ink px-5 text-[14px] font-semibold text-on-ink">
              {!takesOrders ? "Cadastrar" : store.loyaltyEnabled ? "Escolher o prêmio" : "Ligar o cartão"}
            </Link>
          </div>
        )}
      </section>

      <section className="grid gap-4 rounded-[28px] bg-card p-5 shadow-float sm:p-6">
        <div>
          <h2 className="text-[18px] font-bold tracking-[-0.01em] text-ink">Link da sua loja</h2>
          <p className="mt-0.5 text-[13.5px] leading-snug text-fg-2">Cole na bio do Instagram, na legenda do status e nas conversas com clientes.</p>
        </div>
        <PromoKitShare url={url} display={kitDisplayUrl(base, store.slug)} whatsappHref={whatsappShareUrl(kitShareText(store.name, kind, url, garage, onRequest))} />
      </section>

      <section className="grid gap-3 rounded-[28px] bg-card p-5 shadow-float sm:p-6">
        <h2 className="text-[18px] font-bold tracking-[-0.01em] text-ink">Onde usar</h2>
        <ul className="grid gap-2 text-[14px] leading-snug text-fg">
          <li>
            <b className="font-semibold text-ink">No balcão e na vitrine:</b> imprima o cartaz em folha A4 e deixe na altura dos olhos.
          </li>
          <li>
            <b className="font-semibold text-ink">Na sacola ou na entrega:</b> um cartaz pequeno junto do pedido traz o cliente de volta.
          </li>
          <li>
            <b className="font-semibold text-ink">No status do WhatsApp:</b> poste a imagem e cole o link na legenda, uma ou duas vezes por semana.
          </li>
          <li>
            <b className="font-semibold text-ink">No Google (Perfil da Empresa / Google Maps):</b> no seu perfil, em{" "}
            <b className="font-semibold text-ink">Site</b> ou <b className="font-semibold text-ink">Link para pedidos</b>, coloque{" "}
            <span className="font-mono text-[13px] break-all text-ink">{`${base}/loja/${store.slug}`}</span>. Quem acha sua loja no Google
            cai direto na sua página. Ainda não tem perfil? Crie grátis em business.google.com.
          </li>
        </ul>
      </section>
    </div>
  );
}

/** Abre o cartaz em folha inteira com a janela de impressão */
function PrintLink({ piece, main = false }: { piece: string; main?: boolean }) {
  return (
    <Link
      href={`/painel/divulgar/imprimir?peca=${piece}`}
      className={cn(
        "inline-flex h-12 items-center justify-center gap-2 rounded-full px-5 text-[14.5px] font-semibold",
        main ? "bg-ink text-on-ink" : "border-[1.5px] border-line-2 text-ink hover:border-ink",
      )}
    >
      <Printer className="size-4" /> Imprimir
    </Link>
  );
}
