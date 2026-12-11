import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/site/legal/legal-page";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Termos de uso", alternates: { canonical: "/termos" } };

export default async function TermsPage() {
  const s = await getSettings();
  const contact = s.supportEmail || "o suporte pelo WhatsApp informado no app";
  return (
    <LegalPage title="Termos de uso" updated="10 de dezembro de 2026">
      <p>
        O {s.platformName} é uma vitrine digital que conecta moradores de Rinópolis (SP) às lojas e prestadores de serviço da
        cidade. Ao usar o app você concorda com estes termos.
      </p>
      <h2>1. O que o {s.platformName} faz</h2>
      <ul>
        <li>Mostra lojas, produtos, preços, horários e cupons informados por cada loja.</li>
        <li>Envia o seu pedido para a loja escolhida e mostra o andamento informado por ela.</li>
        <li>
          Não vende produtos nem faz entregas: a venda, o preparo, a entrega, o pagamento, trocas e garantias são de
          responsabilidade da loja.
        </li>
      </ul>
      <h2>2. Pedidos e pagamentos</h2>
      <ul>
        <li>O pagamento é feito direto para a loja (Pix, cartão ou dinheiro), na entrega ou retirada.</li>
        <li>A loja pode recusar ou cancelar um pedido (por exemplo, item em falta) e informa o motivo na tela do pedido.</li>
        <li>Você pode cancelar enquanto a loja ainda não aceitou. Depois disso, combine direto com a loja.</li>
        <li>Preços, taxas de entrega e cupons são definidos pela loja e conferidos no momento do pedido.</li>
      </ul>
      <h2>3. Sua conta</h2>
      <ul>
        <li>Informe dados verdadeiros e mantenha sua senha em segredo.</li>
        <li>Avaliações devem refletir a sua experiência real; conteúdo ofensivo ou falso pode ser removido.</li>
        <li>Contas usadas para fraude, abuso ou pedidos falsos podem ser desativadas.</li>
      </ul>
      <h2>4. Para lojistas</h2>
      <ul>
        <li>A loja é responsável pelas informações publicadas, pelos produtos e pelo atendimento dos pedidos.</li>
        <li>Os dados dos clientes recebidos nos pedidos só podem ser usados para atender aquele pedido.</li>
        <li>Destaques pagos e planos seguem as condições mostradas no painel no momento da contratação.</li>
      </ul>
      <h2>5. Contato</h2>
      <p>
        Dúvidas sobre estes termos: {contact}. Veja também a{" "}
        <Link href="/privacidade" className="font-medium text-coral hover:underline">
          política de privacidade
        </Link>
        .
      </p>
    </LegalPage>
  );
}
