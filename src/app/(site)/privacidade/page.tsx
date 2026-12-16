import type { Metadata } from "next";
import { LegalPage } from "@/components/site/legal/legal-page";
import { LegalContact, LegalIdentity } from "@/components/site/legal/legal-info";
import { getSettings } from "@/lib/settings";
import { TERMS_UPDATED } from "@/lib/legal";

export const metadata: Metadata = { title: "Política de privacidade", alternates: { canonical: "/privacidade" } };

export default async function PrivacyPage() {
  const s = await getSettings();
  return (
    <LegalPage title="Política de privacidade" updated={TERMS_UPDATED}>
      <p>
        Esta política explica quais dados o {s.platformName} coleta, para que usa e quais são os seus direitos, de acordo com
        a Lei Geral de Proteção de Dados (LGPD, Lei 13.709/2018).
      </p>
      <LegalIdentity s={s} />

      <h2>Dados que coletamos</h2>
      <ul>
        <li>
          <b>Conta:</b> nome, e-mail, telefone (opcional) e senha (guardada só como código criptográfico, nunca em texto). Se
          você entra com Google, recebemos dele só o seu nome e e-mail.
        </li>
        <li>
          <b>Pedidos:</b> itens, valores, forma de pagamento, nome, WhatsApp e, na entrega, endereço e referência. Com conta,
          também os cupons usados e os selos do cartão fidelidade.
        </li>
        <li>
          <b>Lojistas:</b> dados da loja (nome, endereço, WhatsApp, fotos, CPF ou CNPJ) e o resultado da verificação feita no
          cadastro. Se a loja conecta o Google Agenda, guardamos o e-mail da conta Google conectada e uma chave de acesso
          cifrada, usada só para escrever na agenda &ldquo;Vitraa&rdquo;. Ao desconectar no painel, os dois são apagados.
        </li>
        <li>
          <b>Uso do app:</b> buscas e visitas às lojas, de forma agregada, para mostrar resultados melhores e métricas às lojas.
          O endereço IP é guardado apenas cifrado, para limitar abusos.
        </li>
      </ul>

      <h2>Para que usamos</h2>
      <ul>
        <li>Enviar o seu pedido à loja escolhida e mostrar o andamento a você.</li>
        <li>Manter sua conta, histórico, favoritas, cupons e cartões fidelidade.</li>
        <li>Mandar avisos no celular (só se você permitir) e e-mails sobre a sua conta.</li>
        <li>
          Verificar lojas novas antes de aparecerem no app, para proteger os clientes de cadastros falsos (legítimo interesse).
        </li>
        <li>Prevenir fraudes e abusos (limite de tentativas, bloqueio de contas).</li>
      </ul>

      <h2>Com quem compartilhamos</h2>
      <ul>
        <li>
          Com a loja do pedido: ela vê nome, WhatsApp, endereço e itens para preparar e entregar. Não vendemos seus dados.
        </li>
        <li>
          Com a agenda da loja: se a loja liga a agenda de atendimentos (Google Agenda ou link de agenda), os pedidos que ela
          aceita aparecem na agenda dela com o seu nome, WhatsApp, os itens do pedido, suas respostas e observações e, no
          atendimento em domicílio, o endereço. Pedido cancelado é retirado da agenda. No
          Google Agenda, o {s.platformName} só cria e atualiza a agenda &ldquo;Vitraa&rdquo; na conta da própria loja: não lê os
          outros compromissos dela e não usa dados da conta Google para publicidade nem os repassa a terceiros.
        </li>
        <li>
          Com prestadores que mantêm o serviço funcionando, só no necessário: hospedagem e armazenamento de fotos (Vercel),
          banco de dados (Neon), envio de e-mails (Resend) e entrada com Google.
        </li>
        <li>
          Na verificação de lojas novas: o CNPJ é consultado em bases públicas da Receita Federal (BrasilAPI ou Minha Receita) e
          os dados e fotos da loja, junto com o que a própria loja publica na internet (site, Instagram), são analisados por
          inteligência artificial da Anthropic, que não usa esses dados para treinar seus modelos. Dados de clientes não entram
          nessa verificação.
        </li>
        <li>
          Alguns desses prestadores guardam dados fora do Brasil (principalmente nos Estados Unidos), com contratos e medidas de
          segurança exigidos pela LGPD.
        </li>
        <li>Com autoridades, quando a lei ou uma ordem judicial exigir.</li>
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
        Para pedir acesso aos dados, saber com quem foram compartilhados ou tirar outra dúvida, fale com <LegalContact s={s} />.
        Você também pode reclamar à Autoridade Nacional de Proteção de Dados (ANPD).
      </p>
    </LegalPage>
  );
}
