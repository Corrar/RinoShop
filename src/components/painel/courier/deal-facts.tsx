import { Bike, CalendarDays, Fuel, HandCoins, MapPin, MessageSquareText, Package, Wallet } from "lucide-react";
import type { TermsView } from "@/lib/courier/deal-view";
import { reais } from "@/lib/courier/rules";
import { Facts, nb, type Fact } from "./ui";

const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** O combinado inteiro em linhas curtas: o mesmo quadro na vaga, na hora de fechar e no combinado */
export function DealFacts({ view }: { view: TermsView }) {
  const { terms: t, summary: s } = view;
  const needs = [t.needsBag && "bag", t.cardMachine && "levar a maquininha", t.cash && `receber em dinheiro (até ${reais(t.cashMaxCents ?? 0)} por saída)`].filter(Boolean).join(", ");
  const rows: Fact[] = [
    { icon: <CalendarDays />, label: "Quando", value: upper(s.when) },
    { icon: <HandCoins />, label: "Quanto", value: nb(s.pay) },
    { icon: <Wallet />, label: "Pagamento", value: `${upper(s.payWhen)}, direto da loja para ele` },
    { icon: <Bike />, label: "Moto", value: upper(s.bike) },
    { icon: <Fuel />, label: "Gasolina", value: nb(upper(s.fuel)) },
    { icon: <MapPin />, label: "Onde entrega", value: t.area },
    ...(needs ? [{ icon: <Package />, label: "Precisa", value: nb(upper(needs)) }] : []),
    ...(t.snack ? [{ icon: <Package />, label: "Lanche", value: "A loja dá o lanche" }] : []),
    ...(t.lateCents ? [{ icon: <CalendarDays />, label: "Se a loja desmarcar em cima da hora", value: nb(`Paga ${reais(t.lateCents)}`) }] : []),
    ...(t.note ? [{ icon: <MessageSquareText />, label: "Observação", value: t.note }] : []),
  ];
  return <Facts rows={rows} />;
}
