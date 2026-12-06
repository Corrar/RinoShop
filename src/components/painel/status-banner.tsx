import Link from "next/link";
import { AlertTriangle, Ban, Clock, CreditCard } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { date } from "@/lib/format";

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
    amber: "bg-amber/10 border-amber/30 [&_.banner-icon]:bg-amber [&_.banner-icon]:text-ink",
    danger: "bg-danger/10 border-danger/30 [&_.banner-icon]:bg-danger [&_.banner-icon]:text-ink",
    sky: "bg-sky/10 border-sky/30 [&_.banner-icon]:bg-sky [&_.banner-icon]:text-ink",
  };
  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-3xl border-[.5px] p-4 sm:flex-row sm:items-center sm:gap-4 sm:p-5",
        tones[tone],
        className,
      )}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        {icon && (
          <span className="banner-icon grid size-9 shrink-0 place-items-center rounded-full [&_svg]:size-4">{icon}</span>
        )}
        <div className="min-w-0">
          <p className="font-semibold leading-snug">{title}</p>
          {children && <div className="mt-0.5 text-[13.5px] leading-relaxed text-fg-2">{children}</div>}
        </div>
      </div>
      {action && <div className="shrink-0 sm:ml-auto">{action}</div>}
    </div>
  );
}

/** Avisos de status da loja e da assinatura */
export function StoreStatusBanner({
  status,
  billingEnabled,
  subscription,
}: {
  status: string;
  billingEnabled: boolean;
  subscription: { status: string; currentPeriodEnd: Date | null; plan: { name: string } } | null;
}) {
  const banners: ReactNode[] = [];
  if (status === "PENDING") {
    banners.push(
      <Banner key="pending" tone="amber" icon={<Clock />} title="Sua loja está em análise">
        Nossa equipe confere os dados em até 1 dia útil. Enquanto isso, aproveite para deixar tudo caprichado —
        assim que for aprovada ela aparece para toda a cidade.
      </Banner>,
    );
  }
  if (status === "SUSPENDED") {
    banners.push(
      <Banner key="suspended" tone="danger" icon={<Ban />} title="Sua loja está suspensa e não aparece no app">
        Fale com o suporte do RinoShop para entender o motivo e reativar a sua página.
      </Banner>,
    );
  }
  if (billingEnabled && subscription) {
    const end = subscription.currentPeriodEnd;
    const now = new Date();
    const daysLeft = end ? Math.ceil((end.getTime() - now.getTime()) / 86_400_000) : null;
    if (subscription.status === "TRIAL" && daysLeft != null && daysLeft <= 0) {
      banners.push(
        <Banner
          key="trial-over"
          tone="danger"
          icon={<CreditCard />}
          title="Seu período de teste terminou"
          action={<PlanLink>Escolher plano</PlanLink>}
        >
          Sua loja deixou de aparecer no app. Assine um plano para voltar a receber visitas.
        </Banner>,
      );
    } else if (subscription.status === "TRIAL" && daysLeft != null && daysLeft <= 7) {
      banners.push(
        <Banner
          key="trial"
          tone="amber"
          icon={<CreditCard />}
          title={`Faltam ${daysLeft} dia${daysLeft === 1 ? "" : "s"} do seu teste grátis`}
          action={<PlanLink>Ver planos</PlanLink>}
        >
          O teste termina em {date(end)}. Assine para continuar aparecendo sem interrupção.
        </Banner>,
      );
    } else if (subscription.status === "PAST_DUE" || subscription.status === "CANCELLED") {
      banners.push(
        <Banner
          key="past-due"
          tone="danger"
          icon={<AlertTriangle />}
          title={subscription.status === "PAST_DUE" ? "Pagamento do plano pendente" : "Sua assinatura foi cancelada"}
          action={<PlanLink>Regularizar</PlanLink>}
        >
          Enquanto isso sua loja fica escondida do app público.
        </Banner>,
      );
    }
  }
  if (!banners.length) return null;
  return <div className="grid gap-3">{banners}</div>;
}

function PlanLink({ children }: { children: ReactNode }) {
  return (
    <Link
      href="/painel/plano"
      className="inline-flex h-10 items-center rounded-full bg-fg px-5 text-sm font-semibold text-ink shadow-key"
    >
      {children}
    </Link>
  );
}
