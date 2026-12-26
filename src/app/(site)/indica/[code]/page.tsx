import type { Metadata, ResolvingMetadata } from "next";
import Link from "next/link";
import { Gift } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { findReferralLink, friendCheck, linkRules, refusedText } from "@/lib/referral";
import { FRIEND_DAYS, referralMinText, referralValueText } from "@/lib/referral-rules";
import { StoreLogo } from "@/components/brand/store-visuals";
import { AcceptReferral } from "@/components/site/referral/accept-referral";

const button = "inline-flex h-11 sm:h-12 w-full items-center justify-center rounded-full px-5 text-[14.5px] sm:text-[15px] font-semibold transition-opacity hover:opacity-90";
const card = "mx-auto mt-5 max-w-[460px] rounded-[20px] sm:rounded-[28px] bg-card p-4 shadow-float sm:mt-10 sm:p-8";

export async function generateMetadata({ params }: PageProps<"/indica/[code]">, parent: ResolvingMetadata): Promise<Metadata> {
  const link = await findReferralLink((await params).code);
  const robots = { index: false, follow: false };
  if (!link) return { title: "Convite", robots };
  const title = `Você ganhou ${referralValueText(linkRules(link))} de desconto · ${link.store.name}`;
  const description = "Um amigo indicou esta loja para você. Pegue o desconto do primeiro pedido.";
  // o openGraph daqui troca o do layout inteiro: sem repetir a imagem, o convite chega ao WhatsApp sem ela
  const images = (await parent).openGraph?.images ?? [];
  return { title, description, robots, openGraph: { title, description, images } };
}

/** Convite de um amigo: mostra o desconto; pegar é sempre num toque, nunca ao abrir o link */
export default async function ReferralPage({ params }: PageProps<"/indica/[code]">) {
  const { code } = await params;
  const [link, user] = await Promise.all([findReferralLink(code), getCurrentUser()]);
  if (!link)
    return (
      <div className="px-4 pb-12">
        <div className={`${card} grid justify-items-center gap-3 text-center`}>
          <h1 className="text-[18px] sm:text-[22px] font-bold tracking-[-0.02em] text-ink">Este convite não vale mais</h1>
          <p className="text-[14px] sm:text-[14.5px] leading-snug text-fg-2">A loja pode ter desligado a indicação. Você ainda pode ver as lojas da sua cidade.</p>
          <Link href="/" className={`${button} mt-2 bg-ink text-on-ink`}>
            Ver as lojas
          </Link>
        </div>
      </div>
    );
  const rules = linkRules(link);
  const check = user ? await friendCheck(link, user) : "OK";
  const next = encodeURIComponent(`/indica/${code}`);
  return (
    <div className="px-4 pb-12">
      <div className={card}>
        <div className="flex items-center gap-3">
          <StoreLogo name={link.store.name} logoUrl={link.store.logoUrl} color={link.store.brandColor} size={52} className="max-sm:!size-11" />
          <p className="min-w-0 truncate text-[15px] sm:text-[16px] font-semibold text-ink">{link.store.name}</p>
        </div>
        <h1 className="mt-4 sm:mt-5 text-[22px] sm:text-[28px] font-bold leading-[1.08] tracking-[-0.03em] text-ink">
          {link.user.name.split(" ")[0]} te deu {referralValueText(rules)} de desconto
        </h1>
        <p className="mt-2 text-[14px] sm:text-[15px] leading-snug text-fg-2">
          Para o seu primeiro pedido nesta loja{referralMinText(rules)}. Vale por {FRIEND_DAYS} dias.
        </p>
        <div className="mt-5 sm:mt-6 grid gap-2.5">
          {!user ? (
            <>
              <Link href={`/cadastro?next=${next}`} className={`${button} bg-coral text-white`}>
                Criar conta e pegar
              </Link>
              <Link href={`/entrar?next=${next}`} className={`${button} border-[1.5px] border-ink text-ink`}>
                Já tenho conta
              </Link>
            </>
          ) : check === "OK" ? (
            <AcceptReferral code={code} />
          ) : (
            <>
              <p role="status" className="rounded-[16px] bg-sunken px-4 py-3 text-[13px] sm:text-[14px] leading-snug text-fg">
                {refusedText(check)}
              </p>
              <Link href={`/loja/${link.store.slug}`} className={`${button} bg-ink text-on-ink`}>
                Ver a loja
              </Link>
            </>
          )}
        </div>
        <p className="mt-4 sm:mt-5 flex items-start gap-2 text-[12.5px] sm:text-[13px] leading-snug text-fg-3">
          <Gift className="mt-px size-4 shrink-0" />
          Quando o seu pedido for concluído, {link.user.name.split(" ")[0]} também ganha um cupom e vê o seu primeiro nome nele.
        </p>
      </div>
    </div>
  );
}
