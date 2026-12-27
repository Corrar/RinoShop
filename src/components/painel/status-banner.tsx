import Link from "next/link";
import { AlertTriangle, Ban, Clock, CreditCard } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { date } from "@/lib/format";
import { trialNotice } from "@/lib/plan-rules";

type Tone = "amber" | "danger" | "sky";

export function Banner({
  tone = "amber",
  icon,
  title,
  children,
  action,
  className,
}: {
  tone?: Tone;
  icon?: ReactNode;
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  const tones: Record<Tone, string> = {
    amber: "bg-[color-mix(in_srgb,var(--color-amber)_12%,var(--color-card))] border-amber/40 [&_.banner-icon]:bg-amber [&_.banner-icon]:text-[#121211]",
    danger: "bg-coral-soft border-coral/25 [&_.banner-icon]:bg-coral [&_.banner-icon]:text-white",
    sky: "bg-[color-mix(in_srgb,var(--color-sky)_12%,var(--color-card))] border-sky/30 [&_.banner-icon]:bg-sky [&_.banner-icon]:text-white",
  };
  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center sm:gap-4",
        tones[tone],
        className,
      )}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        {icon && (
          <span className="banner-icon grid size-9 shrink-0 place-items-center rounded-full [&_svg]:size-4">{icon}</span>
        )}
        <div className="min-w-0">
          <p className="font-semibold leading-snug text-ink">{title}</p>
          {children && <div className="mt-0.5 text-[13.5px] leading-relaxed text-fg">{children}</div>}
        </div>
      </div>
      {action && <div className="shrink-0 sm:ml-auto">{action}</div>}
    </div>
  );
}

/** Avisos de status da loja e da assinatura */
export function StoreStatusBanner({
  status,
  checking = false,
  rejectReason,
  supportHref,
  billingEnabled,
  subscription,
  inApp = false,
}: {
  status: string;
  /** a verificação automática ainda está conferindo (sem parecer) */
  checking?: boolean;
  /** motivo da recusa, escrito para o lojista */
  rejectReason?: string | null;
  /** link do WhatsApp do suporte (Configurações), se houver */
  supportHref?: string | null;
  billingEnabled: boolean;
  subscription: { status: string; currentPeriodEnd: Date | null; plan: { name: string; priceMonthly: number } } | null;
  /** app da Play Store: sem convite para assinar (ver lib/app-mode.ts) */
  inApp?: boolean;
}) {
  const banners: ReactNode[] = [];
  if (status === "PENDING") {
    banners.push(
      checking ? (
        <Banner key="pending" tone="amber" icon={<Clock />} title="Estamos conferindo os dados da sua loja">
          Quase sempre leva poucos minutos e você não precisa fazer nada. Enquanto isso, monte sua página e as fotos:
          assim que for aprovada, ela aparece para toda a Região e você recebe um aviso.
        </Banner>
      ) : (
        <Banner key="pending" tone="amber" icon={<Clock />} title="Sua loja está em análise">
          Nossa equipe confere os dados em até 1 dia útil. Enquanto isso, aproveite para deixar tudo caprichado —
          assim que for aprovada ela aparece para toda a Região.
        </Banner>
      ),
    );
  }
  if (status === "REJECTED") {
    banners.push(
      <Banner key="rejected" tone="danger" icon={<Ban />} title="Não conseguimos aprovar o cadastro da sua loja">
        {rejectReason || "Não conseguimos confirmar os dados do cadastro."} Se achar que é engano, fale com o suporte do
        Vitraa
        <SupportLink href={supportHref} />: a gente revê com uma pessoa.
      </Banner>,
    );
  }
  if (status === "SUSPENDED") {
    banners.push(
      <Banner key="suspended" tone="danger" icon={<Ban />} title="Sua loja está suspensa e não aparece no app">
        Fale com o suporte do Vitraa
        <SupportLink href={supportHref} /> para entender o motivo e reativar a sua página.
      </Banner>,
    );
  }
  if (billingEnabled && subscription) {
    // teste de plano grátis não gera aviso: a loja segue no ar (ver lib/plan-rules.ts)
    const trial = trialNotice(subscription);
    if (trial?.kind === "over") {
      banners.push(
        <Banner
          key="trial-over"
          tone="danger"
          icon={<CreditCard />}
          title="Seu período de teste terminou"
          action={inApp ? <PlanLink>Ver meu plano</PlanLink> : <PlanLink>Escolher plano</PlanLink>}
        >
          {inApp ? "Sua loja deixou de aparecer para os clientes." : "Sua loja deixou de aparecer no app. Assine um plano para voltar a receber visitas."}
        </Banner>,
      );
    } else if (trial?.kind === "ending") {
      banners.push(
        <Banner
          key="trial"
          tone="amber"
          icon={<CreditCard />}
          title={trial.daysLeft === 1 ? "Falta 1 dia do seu teste grátis" : `Faltam ${trial.daysLeft} dias do seu teste grátis`}
          action={inApp ? undefined : <PlanLink>Ver planos</PlanLink>}
        >
          O teste termina em {date(subscription.currentPeriodEnd)}.{inApp ? "" : " Assine para continuar aparecendo sem interrupção."}
        </Banner>,
      );
    } else if (subscription.status === "PAST_DUE" || subscription.status === "CANCELLED") {
      banners.push(
        <Banner
          key="past-due"
          tone="danger"
          icon={<AlertTriangle />}
          title={subscription.status === "PAST_DUE" ? "Pagamento do plano pendente" : "Sua assinatura foi cancelada"}
          action={inApp ? <PlanLink>Ver meu plano</PlanLink> : <PlanLink>Regularizar</PlanLink>}
        >
          Enquanto isso sua loja fica escondida do app público.
        </Banner>,
      );
    }
  }
  if (!banners.length) return null;
  return <div className="grid gap-3">{banners}</div>;
}

/** " pelo WhatsApp", quando o suporte tem número em Configurações */
function SupportLink({ href }: { href?: string | null }) {
  if (!href) return null;
  return (
    <>
      {" "}
      pelo{" "}
      <a href={href} target="_blank" rel="noreferrer" className="font-semibold underline underline-offset-2">
        WhatsApp
      </a>
    </>
  );
}

function PlanLink({ children }: { children: ReactNode }) {
  return (
    <Link
      href="/painel/plano"
      className="inline-flex h-10 items-center rounded-[10px] bg-coral px-5 text-sm font-semibold text-white hover:brightness-95"
    >
      {children}
    </Link>
  );
}
