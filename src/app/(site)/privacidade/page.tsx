import type { Metadata } from "next";
import Link from "next/link";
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
          você entra com Google ou com Apple, recebemos deles só o seu nome e e-mail (na Apple, pode ser um e-mail oculto).
          Também os endereços de entrega que você usou ou salvou (até 5), que você apaga quando quiser no Perfil.
        </li>
        <li>
          <b>Pedidos:</b> itens, valores, forma de pagamento, nome, WhatsApp e, na entrega, endereço e referência. Em serviços,
          também o dia e o horário preferidos e as suas respostas às perguntas da loja (ex.: modelo do carro). Com conta, também
          os cupons usados e os selos do cartão fidelidade.
        </li>
        <li>
          <b>Pedidos de orçamento:</b> o que você precisa, para quando, até 3 fotos (se quiser enviar), seu nome e WhatsApp, e a
          resposta da loja. As fotos não ficam públicas: só você e a loja abrem, e a localização gravada nelas pelo celular é
          apagada.
        </li>
        <li>
          <b>Localização (opcional):</b> só se você permitir. Ao tocar em &ldquo;Usar minha localização&rdquo; no endereço de
          entrega, o celular informa a posição exata (GPS), que usamos para achar a rua e o bairro e preencher o endereço. Com a
          permissão dada, o app também lê a posição ao mostrar as lojas, para dizer a que distância elas estão. Essa conta é
          feita no próprio aparelho: a posição fica só nele, por até 30 minutos, e não é guardada nos nossos servidores. Você
          pode tirar a permissão quando quiser nas configurações do navegador.
        </li>
        <li>
          <b>Avaliações:</b> a nota, o comentário e a foto (se você enviar uma) aparecem na página da loja, com o seu primeiro
          nome. A foto passa por uma conferência antes de aparecer, e a localização gravada nela pelo celular é apagada.
        </li>
        <li>
          <b>Lojistas:</b> dados da loja (nome, razão social, endereço, telefone, WhatsApp, e-mail, redes sociais, fotos, CPF ou
          CNPJ) e o resultado da verificação feita no cadastro e quando a loja muda o que o cliente vê primeiro. Se a loja conecta o Google Agenda, guardamos o e-mail da conta
          Google conectada e uma chave de acesso cifrada, usada só para escrever na agenda &ldquo;Vitraa&rdquo;. Ao desconectar
          no painel, os dois são apagados.
        </li>
        <li>
          <b>Uso do app:</b> as buscas feitas no app, com a cidade escolhida ou escrita na hora (com conta, ficam ligadas a ela por
          até 90 dias; sem conta, só com um código derivado do endereço IP, nunca o IP em si; depois disso servem só para estatística e são apagadas em até 1
          ano), as visitas e os cliques nas lojas (WhatsApp, cupons, favoritas,
          destaques), contados por loja e sem identificar você, e, no site, páginas vistas e tempo de carregamento medidos sem
          cookies (Vercel Web Analytics e Speed Insights).
        </li>
        <li>
          <b>Pedidos de loja nova:</b> quando você toca em &ldquo;Quero essa loja no Vitraa&rdquo;, guardamos o que você
          procurava, a cidade escolhida ou escrita e um código derivado do endereço IP (nunca o IP em si, nem a sua conta), para contar
          cada pessoa uma vez só. O código é apagado 90 dias depois da última vez que você pediu a mesma loja, e o pedido, em
          até 1 ano. A comerciantes mostramos
          só o que foi procurado, a cidade e quantas pessoas procuraram, nunca quem.
        </li>
        <li>
          <b>Segurança e erros:</b> o endereço IP é usado para limitar abusos (excesso de tentativas de login, cadastro e
          outras ações). Guardamos só um código derivado dele, nunca o IP em si, durante a janela de cada limite (de minutos a
          um dia), e uma faxina diária apaga as janelas vencidas. Erros
          do app são registrados (página e mensagem do erro) e apagados em 30 dias.
        </li>
        <li>
          <b>Avisos no celular:</b> se você permitir as notificações, guardamos o endereço de entrega dos avisos que o seu
          navegador cria (um identificador do aparelho no serviço de notificações do Google, da Apple ou da Mozilla). Os avisos
          de um pedido ou de um orçamento param quando ele termina. Com as notificações permitidas, guardamos também a loja e a
          quantidade de itens da sacola que ficou esperando, por até 30 dias, para lembrar você dela.
        </li>
        <li>
          <b>Atendimento:</b> as mensagens que você manda para o nosso e-mail de atendimento (nome, e-mail, assunto e texto).
        </li>
        <li>
          <b>No aparelho:</b> um cookie de sessão para manter você conectado e, no próprio navegador, a sacola, seu nome, WhatsApp
          e endereço para o próximo pedido, as buscas recentes e preferências da tela. Ao sair da conta, a sacola, seus dados e as buscas saem deste aparelho. Não usamos cookies de publicidade.
        </li>
      </ul>

      <h2>Para que usamos</h2>
      <ul>
        <li>Enviar o seu pedido ou pedido de orçamento à loja escolhida e mostrar o andamento a você.</li>
        <li>Manter sua conta, histórico, favoritas, cupons e cartões fidelidade.</li>
        <li>
          Dar o desconto de “Indique um amigo”: quem convida e quem aceita veem o primeiro nome um do outro, e a loja vê os dois.
        </li>
        <li>Mandar avisos no celular (só se você permitir) e e-mails sobre a sua conta.</li>
        <li>Mostrar resultados de busca melhores e métricas de visitas às lojas.</li>
        <li>Saber que lojas faltam em cada cidade e convidar comerciantes para o app.</li>
        <li>Responder às mensagens enviadas ao atendimento.</li>
        <li>
          Verificar lojas novas antes de aparecerem no app, para proteger os clientes de cadastros falsos (legítimo interesse).
        </li>
        <li>Prevenir fraudes e abusos (limite de tentativas, bloqueio de contas) e corrigir erros do app.</li>
      </ul>

      <h2>Com quem compartilhamos</h2>
      <ul>
        <li>
          Com a loja do pedido: ela vê nome, WhatsApp, endereço, itens, suas respostas e observações para preparar e entregar.
          A loja pode dar acesso à equipe dela: o atendente vê os pedidos, e o entregador vê só o nome, o telefone, o endereço e
          os itens das entregas passadas para ele, até concluir. Não vendemos seus dados.
        </li>
        <li>
          Com a loja a que você pede orçamento: ela e o atendente dela veem o texto, as fotos, seu nome e seu WhatsApp para
          responder.
        </li>
        <li>
          Com a agenda da loja: se a loja liga a agenda de atendimentos (Google Agenda ou link de agenda), os pedidos que ela
          aceita aparecem na agenda dela com o seu nome, WhatsApp, os itens do pedido, suas respostas e observações e, no
          atendimento em domicílio, o endereço. Pedido cancelado é retirado da agenda. No
          Google Agenda, o {s.platformName} só cria e atualiza a agenda &ldquo;Vitraa&rdquo; na conta da própria loja: não lê os
          outros compromissos dela e não usa dados da conta Google para publicidade nem os repassa a terceiros.
        </li>
        <li>
          Com prestadores que mantêm o serviço funcionando, só no necessário: hospedagem, armazenamento de fotos e medição de
          visitas e desempenho (Vercel), banco de dados (Neon), envio e recebimento de e-mails (Resend), entrada com Google e com
          Apple, e os serviços de notificação do navegador (Google, Apple, Mozilla), que recebem só o aviso a entregar.
        </li>
        <li>
          Carteira do Google: se você guardar o cartão fidelidade nela, o Google recebe o seu primeiro nome, a loja e os selos
          do cartão.
        </li>
        <li>
          Mapas e endereços: a posição do &ldquo;Usar minha localização&rdquo; e o endereço das lojas são enviados ao serviço
          de mapas do OpenStreetMap (Nominatim) para achar a rua ou o ponto no mapa; os mapas das lojas são carregados do
          OpenStreetMap; a busca de bairro consulta os Correios pelo ViaCEP (só cidade e nome do bairro).
        </li>
        <li>
          Inteligência artificial da Anthropic (Claude), que não usa esses dados para treinar seus modelos, nestes casos:
          <ul className="mt-1.5">
            <li>
              Atendimento por e-mail: as mensagens enviadas ao atendimento, de clientes e de lojistas, são lidas e respondidas
              com ajuda de IA. Casos delicados (dados pessoais, reclamações graves, fraude) vão para uma pessoa da equipe.
            </li>
            <li>
              Verificação de lojas (no cadastro e quando a loja no ar troca nome, descrição, logo ou capa): o CNPJ é consultado em bases públicas da Receita Federal (BrasilAPI ou Minha Receita) e
              os dados e fotos da loja, junto com o que a própria loja publica na internet (site, Instagram), são analisados por
              IA.
            </li>
            <li>
              Fotos de avaliações: antes de aparecer na página da loja, a foto é conferida por IA. Se houver dúvida, uma pessoa
              da equipe decide.
            </li>
            <li>
              Ferramentas do painel do lojista: a leitura de fotos de cardápio ou produtos para cadastrar itens, o enquadramento
              automático de logo, capa e banner, e a conferência do ramo digitado no cadastro da empresa.
            </li>
          </ul>
        </li>
        <li id="instagram">
          Instagram (Meta): na página de uma loja que mostra posts do Instagram, o quadro do post é carregado do próprio
          Instagram quando chega perto da tela, e o Instagram pode registrar a visita e usar cookies dele, conforme a política
          de privacidade da Meta. Se a loja conecta a conta dela (conta profissional), o {s.platformName} recebe só o nome de
          usuário e os posts públicos mais recentes (foto, legenda e link), guarda uma cópia das fotos para mostrar na página e
          guarda o acesso cifrado. A loja pode desconectar no painel, e quem tira o acesso do {s.platformName} nas
          configurações do Instagram ou pede a exclusão pela Meta tem o acesso e os posts copiados apagados na hora.
        </li>
        <li id="whatsapp">
          WhatsApp (Meta): se a loja conecta o WhatsApp Business dela ao {s.platformName}, as mensagens que você manda para o
          número da loja passam pela Meta e pelo {s.platformName}, que responde em nome da loja com o link do cardápio e avisa
          o andamento do seu pedido nessa conversa. Guardamos só o seu número (ou o identificador do WhatsApp, se você usa nome de usuário), o nome do seu perfil e o horário da
          última mensagem (não guardamos o texto das conversas), e apagamos esses dados depois de 90 dias sem mensagem ou
          quando a loja desconecta. Para parar de receber as respostas automáticas, é só pedir à loja na própria conversa.
        </li>
        <li>
          Alguns desses prestadores guardam ou processam dados fora do Brasil (principalmente nos Estados Unidos e, no caso do
          OpenStreetMap, no Reino Unido e na União Europeia), com as medidas de segurança exigidas pela LGPD.
        </li>
        <li>Com autoridades, quando a lei ou uma ordem judicial exigir.</li>
      </ul>

      <h2>Por quanto tempo</h2>
      <p>
        Enquanto sua conta estiver ativa e pelo tempo necessário para obrigações legais. Pedidos feitos sem conta ficam
        acessíveis só por quem tem o link do pedido. Pedidos de orçamento são apagados com as fotos depois de 90 dias sem
        mudança; os aceitos, depois de 1 ano. Os prazos menores (IP, erros, localização) estão descritos acima.
      </p>

      <h2>Seus direitos</h2>
      <p>
        Você pode corrigir seus dados em Perfil, tirar pedidos do seu histórico em Meus pedidos e excluir a conta você
        mesmo em Perfil › Segurança (lojista também em Minha conta, no painel). Ao excluir, apagamos cadastro, favoritas,
        avaliações, cartões fidelidade, pedidos de orçamento (com as fotos) e avisos no celular; os pedidos ficam no histórico da loja (obrigação fiscal e
        financeira), mas sem seu nome, telefone, endereço, observações e respostas. Se não conseguir entrar, veja{" "}
        <Link href="/excluir-conta" className="font-medium text-coral hover:underline">
          como excluir sua conta
        </Link>{" "}
        sem o app. Para pedir acesso aos dados, saber com quem foram compartilhados ou tirar outra dúvida, fale com{" "}
        <LegalContact s={s} />. Você também pode reclamar à Autoridade Nacional de Proteção de Dados (ANPD).
      </p>
    </LegalPage>
  );
}
