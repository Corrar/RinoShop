import { date } from "@/lib/format";
import { dayStart, localDayKey } from "@/lib/dates";
import { DEFAULT_ZONE, type StoreZone } from "@/lib/store-zone";

/* Peças do tíquete de cupom (canhoto) — sem dependências de servidor, usadas no app e no painel */

/** Faltam menos de 3 dias? */
export function endsSoon(endsAt: Date | null, now = Date.now()) {
  return Boolean(endsAt && new Date(endsAt).getTime() - now < 3 * 86_400_000);
}

/** `tz` = fuso da loja (storeZone): o último dia do cupom é o dia de lá */
export function expiresLabel(endsAt: Date | null, now = Date.now(), tz: StoreZone = DEFAULT_ZONE) {
  if (!endsAt) return "Sem data para acabar";
  const midnight = (d: Date) => dayStart(localDayKey(d, tz), tz).getTime();
  // dias de calendário na cidade da loja (o cupom acaba às 23h59 do último dia): hoje, amanhã, em N dias
  const days = Math.round((midnight(new Date(endsAt)) - midnight(new Date(now))) / 86_400_000);
  if (days <= 0) return "Acaba hoje";
  if (days === 1) return "Acaba amanhã";
  if (days <= 7) return `Acaba em ${days} dias`;
  return `Até ${date(endsAt, { day: "2-digit", month: "short", timeZone: tz })}`;
}

export const COUPON_TONES = {
  PERCENT: { bg: "bg-coral-soft", text: "text-coral", emoji: "🏷️" },
  FIXED: { bg: "bg-coral-soft", text: "text-coral", emoji: "💰" },
  FREE_DELIVERY: { bg: "bg-mint-soft", text: "text-mint", emoji: "🛵" },
  GIFT: { bg: "bg-lavender-soft", text: "text-lavender", emoji: "🎁" },
} as const;

/** Valor grande do canhoto: "15% OFF", "R$ 20 OFF", "Frete grátis", "Brinde" */
export function StubValue({ type, value }: { type: string; value: number }) {
  if (type === "PERCENT")
    return (
      <span className="flex items-start font-extrabold leading-none tracking-[-0.04em]">
        <span className="text-[28px]">{value}</span>
        <span className="ml-px mt-[3px] grid text-[13px] leading-[0.95] tracking-normal">
          <span>%</span>
          <span className="text-[10px]">OFF</span>
        </span>
      </span>
    );
  if (type === "FIXED")
    return (
      <span className="flex items-start font-extrabold leading-none tracking-[-0.04em]">
        <span className="mr-0.5 mt-[3px] text-[11px] tracking-normal">R$</span>
        <span className="text-[28px]">{Math.floor(value / 100)}</span>
        <span className="ml-0.5 mt-[3px] grid text-[10px] leading-[1.1] tracking-normal">
          {value % 100 > 0 && <span className="text-[12px]">,{String(value % 100).padStart(2, "0")}</span>}
          <span>OFF</span>
        </span>
      </span>
    );
  return (
    <span className="grid text-center text-[15px] font-extrabold leading-[1.05] tracking-[-0.02em]">
      {type === "FREE_DELIVERY" ? (
        <>
          <span>Frete</span>
          <span>grátis</span>
        </>
      ) : (
        <span>Brinde</span>
      )}
    </span>
  );
}


export const couponTone = (type: string) => COUPON_TONES[type as keyof typeof COUPON_TONES] ?? COUPON_TONES.GIFT;
