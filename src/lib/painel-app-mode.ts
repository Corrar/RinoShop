import { money } from "./format";
import { isShown } from "./painel-kit";
import { KITS, type TradeKit } from "./trade-kits";

/**
 * O que muda no painel quando o lojista está no app Android (ver lib/app-mode.ts).
 * Regra da Play: nada de preço, "a pagar", contador de pagamento pendente ou convite
 * para comprar plano ou destaque dentro do app. Fora do app, tudo fica igual.
 */

export type PainelLink = { href: string; label: string; badge?: number };

/** Divulgar, Destaques e Plano no menu. No app: sem Destaques e sem selo de pagamento pendente. */
export function growthLinks(inApp: boolean, pendingPayments: number): PainelLink[] {
  return [
    { href: "/painel/divulgar", label: "Divulgar" },
    ...(inApp ? [] : [{ href: "/painel/destaques", label: "Destaques", badge: pendingPayments || undefined }]),
    // no app a página Plano só mostra o plano atual e o uso
    { href: "/painel/plano", label: "Plano" },
  ];
}

/** Quarta aba da barra do celular: Destaques no site; no app, a página da loja. */
export function painelTabExtra(inApp: boolean, pendingPayments: number): PainelLink {
  return inApp
    ? { href: "/painel/loja", label: "Loja" }
    : { href: "/painel/destaques", label: "Destaques", badge: pendingPayments || undefined };
}

const NEW_ITEM: Record<TradeKit["items"], { href: string; label: string; description: string }> = {
  Produtos: { href: "/painel/produtos/novo", label: "Novo produto", description: "Foto, preço e descrição" },
  Cardápio: { href: "/painel/produtos/novo", label: "Novo produto", description: "Foto, preço e descrição" },
  Serviços: { href: "/painel/produtos/novo", label: "Novo serviço", description: "Preço, tempo e descrição" },
  Peças: { href: "/painel/produtos/pecas", label: "Novas peças", description: "Várias fotos de uma vez" },
};

/** Botão central "Criar" da barra do celular. No app: sem destaque (compra). `hidden`: telas guardadas neste kit (hiddenAreas) */
export function painelCreateActions(inApp: boolean, kit: TradeKit = KITS.standard, hidden: readonly string[] = []): { href: string; label: string; description: string }[] {
  return [
    ...(kit.people
      ? [
          { href: "/painel/agenda?novo=1", label: "Marcar consulta", description: "Dia e hora na sua agenda" },
          { href: "/painel/pacientes/novo", label: `Novo ${kit.people.one.toLowerCase()}`, description: "Nome e WhatsApp já bastam" },
        ]
      : []),
    ...(kit.id === "garage" ? [{ href: "/painel/veiculos/novo", label: "Novo veículo", description: "Fotos, preço e se aceita troca" }] : []),
    NEW_ITEM[kit.items],
    { href: "/painel/assistente", label: "Assistente", description: "Conte o que faz e eu monto com você" },
    { href: "/painel/promocoes/novo", label: "Promoção do dia", description: "Envie a arte ou escolha o desconto" },
    { href: "/painel/cupons/novo", label: "Novo cupom", description: "Desconto para atrair clientes" },
    ...(inApp ? [] : [{ href: "/painel/destaques/novo", label: "Novo destaque", description: "Apareça primeiro no app" }]),
    { href: "/painel/divulgar", label: "Divulgar loja", description: "QR code, status e link" },
  ].filter((a) => isShown(a.href, hidden));
}

/** Atalho de destaques na visão geral; null no app (o lugar fica com outro atalho). */
export function promoShortcut(inApp: boolean, pendingPromos: number, activePromos: number) {
  if (inApp) return null;
  return {
    caption: pendingPromos ? `${pendingPromos} a pagar` : activePromos ? `${activePromos} no ar` : "Anunciar",
    alert: pendingPromos > 0,
  };
}

/** Partes da página Plano. No app: só o plano atual e o uso, com ou sem cobrança ligada. */
export function planPageView(inApp: boolean, billing: boolean) {
  return {
    description: inApp
      ? "Veja seu plano atual e quanto da sua loja ele já está usando."
      : "Escolha o plano que combina com o tamanho da sua loja. Sem fidelidade: cancele quando quiser.",
    launchCard: !inApp && !billing,
    plans: !inApp,
    payments: !inApp,
  };
}

/** Aviso do plano no cadastro de empresa. No app: sem preço e sem falar de cobrança futura. */
export function planNoteFor({
  billingEnabled,
  trialDays,
  plan,
  inApp,
}: {
  billingEnabled: boolean;
  trialDays: number;
  plan: { name: string; priceMonthly: number } | null;
  inApp: boolean;
}) {
  if (inApp)
    return billingEnabled
      ? { headline: "Cadastre sua loja em poucos minutos", pill: "Cadastro rápido", detail: `Sua loja começa no plano ${plan?.name ?? "inicial"}.` }
      : { headline: "Cadastro grátis", pill: "Grátis", detail: "Cadastrar sua loja no Vitraa não custa nada." };
  return billingEnabled
    ? {
        headline: `${trialDays} dias grátis para testar`,
        pill: `${trialDays} dias grátis`,
        detail: `Sua loja começa no plano ${plan?.name ?? "inicial"}${plan?.priceMonthly ? ` (${money(plan.priceMonthly)}/mês depois do teste)` : ""}. Sem cartão de crédito agora.`,
      }
    : {
        headline: "Grátis durante o lançamento",
        pill: "Grátis no lançamento",
        detail: "Cadastrar e manter sua loja no Vitraa não custa nada agora. Você será avisado antes de qualquer cobrança.",
      };
}
