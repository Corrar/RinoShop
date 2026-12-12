import type { Metadata } from "next";
import { LegalPage } from "@/components/site/legal/legal-page";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Política de privacidade", alternates: { canonical: "/privacidade" } };

export default async function PrivacyPage() {
  const s = await getSettings();
  const contact = s.supportEmail || "o suporte pelo WhatsApp informado no app";
  return (
    <LegalPage title="Política de privacidade" updated="10 de dezembro de 2026">
      <p>
        Esta política explica quais dados o {s.platformName} coleta, para que usa e quais são os seus direitos, de acordo com
        a Lei Geral de Proteção de Dados (LGPD, Lei 13.709/2018).
      </p>
      <h2>Dados que coletamos</h2>
      <ul>
        <li>
          <b>Conta:</b> nome, e-mail, telefone (opcional) e senha (guardada só como código criptográfico, nunca em texto).
        </li>
        <li>
          <b>Pedidos:</b> itens, valores, forma de pagamento, nome, WhatsApp e, na entrega, endereço e referência.
        </li>
        <li>
          <b>Uso do app:</b> buscas e visitas às lojas, de forma agregada, para mostrar resultados melhores e métricas às lojas.
          O endereço IP é guardado apenas cifrado, para limitar abusos.
        </li>
      </ul>
      <h2>Para que usamos</h2>
      <ul>
        <li>Enviar o seu pedido à loja escolhida e mostrar o andamento a você.</li>
        <li>Manter sua conta, histórico e favoritos.</li>
        <li>Prevenir fraudes e abusos (limite de tentativas, bloqueio de contas).</li>
      </ul>
      <h2>Com quem compartilhamos</h2>
      <ul>
        <li>
          Com a loja do pedido: ela vê nome, WhatsApp, endereço e itens para preparar e entregar. Não vendemos seus dados.
        </li>
        <li>Com provedores de infraestrutura (hospedagem e banco de dados), apenas para manter o serviço no ar.</li>
      </ul>
      <h2>Por quanto tempo</h2>
      <p>
        Enquanto sua conta estiver ativa e pelo tempo necessário para obrigações legais. Pedidos feitos sem conta ficam
        acessíveis só por quem tem o link do pedido.
      </p>
      <h2>Seus direitos</h2>
      <p>
        Você pode corrigir seus dados em Perfil, tirar pedidos do seu histórico em Meus pedidos e excluir a conta você
        mesmo em Perfil › Segurança. Ao excluir, apagamos cadastro, favoritas, avaliações e avisos no celular; os pedidos
        ficam no histórico da loja (obrigação fiscal e financeira), mas sem seu nome, telefone, endereço e observações.
        Para pedir acesso aos dados ou tirar outra dúvida, fale com {contact}.
      </p>
    </LegalPage>
  );
}
