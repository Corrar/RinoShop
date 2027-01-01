import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/site/legal/legal-page";
import { LegalContact, LegalIdentity } from "@/components/site/legal/legal-info";
import { network } from "@/lib/courier/gate";
import { NotOpenYet } from "@/components/site/legal/network-off";
import { getSettings } from "@/lib/settings";
import { APPEAL_DAYS } from "@/lib/courier/cases";
import { MAX_FIXES } from "@/lib/courier/check-view";
import { ANSWER_BY } from "@/lib/courier/rules";
import { FAIL_KEEP_DAYS } from "@/lib/delivery-fail";
import { HANDOFF_KEEP_DAYS } from "@/lib/handoff";
import { AI_CHECK_TEXT, CLIENTS_KEEP_DAYS, DB_HISTORY_TEXT, DOCS_DELETE_TEXT, TERMS_UPDATED } from "@/lib/legal";

export const metadata: Metadata = { title: "Política de privacidade", alternates: { canonical: "/privacidade" } };

export default async function PrivacyPage() {
  const [s, net] = await Promise.all([getSettings(), network()]);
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
          os cupons usados e os selos do cartão fidelidade. Se a forma de pagamento mudar na entrega, fica no pedido a forma de antes,
          quando mudou e quem mudou. A loja vê quem foi; você vê a troca, sem o nome.
        </li>
        <li>
          <b>Código de entrega:</b> quando a loja aceita uma entrega, você recebe um código de 6 números para dizer a quem entrega.
          Ele não aparece no painel da loja nem para quem entrega e é apagado quando o pedido é entregue. Se o pedido fica com outra pessoa, quem entrega
          anota com quem ficou: aparece para você e a loja e sai em {HANDOFF_KEEP_DAYS} dias, junto com o código de pedido que não foi
          entregue. Fica gravado quem confirmou a entrega e quando. Quando a entrega não dá certo, o motivo que quem entrega escreveu fica com a loja
          e é apagado quando o pedido termina (ou em {FAIL_KEEP_DAYS} dias).
        </li>
        <li>
          <b>Entregas feitas e dinheiro recebido:</b> de cada entrega concluída, guardamos quem entregou, quando, o valor combinado e
          quanto foi pago em dinheiro. Quem entrega vê as próprias entregas, com o número do pedido e o bairro, sem nome, telefone ou rua. A loja e quem entrega
          marcam e conferem o dinheiro levado à loja. Quem está entregando pode abrir o próprio contato de emergência; a localização
          que a pessoa manda a ele vai direto pelo WhatsApp, sem ficar no Vitraa. Se quem entrega marca uma pausa, as lojas em que trabalha veem até
          que hora ela vai. Se avisa de um problema no caminho (pneu furado, acidente), as lojas dos pedidos que estão com a pessoa veem o motivo por até 6 horas.
        </li>
        <li>
          <b>Pedidos de orçamento:</b> o que você precisa, para quando, até 3 fotos (se quiser enviar), seu nome e WhatsApp, e a
          resposta da loja. As fotos não ficam públicas: só você e a loja abrem, e a localização gravada nelas pelo celular é
          apagada.
        </li>
        <li>
          <b>Matrículas e aulas:</b> nome de quem vai estudar, seu WhatsApp, o recado, o curso, a turma, as aulas marcadas, as
          faltas e a resposta da escola. Se você disser em que dias e horários pode fazer as aulas, a escola usa isso só para
          marcar, e apagamos quando o pedido é recusado ou cancelado, ou quando as aulas terminam. Se quem vai estudar tem menos de 18 anos, quem pede é o responsável, e guardamos também o nome dele.
        </li>
        <li>
          <b>Localização (opcional):</b> só se você permitir. Ao tocar em &ldquo;Usar minha localização&rdquo; no endereço de
          entrega, o celular informa a posição exata (GPS), que usamos para achar a rua e o bairro e preencher o endereço. Com a
          permissão dada, o app também lê a posição ao mostrar as lojas, para dizer a que distância elas estão. Essa conta é
          feita no próprio aparelho: a posição fica só nele, por até 30 minutos, e não é guardada nos nossos servidores. Você
          pode tirar a permissão quando quiser nas configurações do navegador. A posição de quem entrega é outro caso, explicado
          logo abaixo.
        </li>
        <li>
          <b>Posição de quem entrega:</b> o cliente só vê se a pessoa que entrega permitir a localização e ligar isso, que começa desligado. Quem liga uma vez não precisa repetir:
          nas próximas entregas, a posição liga sozinha quando ela sai para entregar, e um aviso com o botão de desligar fica à vista. Desligar vale também para as próximas. É
          um pedido por vez, só enquanto ele está a caminho e com o app aberto. Só o cliente daquele pedido (ou quem tiver o link dele) e a loja veem, sempre com
          a hora. A posição se atualiza a cada poucos segundos, e guardamos apenas a última, não o trajeto. Ela é apagada quando a pessoa para de compartilhar e quando
          o pedido é entregue, é cancelado ou troca de entregador. O que sobrar por alguma falha sai em até 2 dias.
          Ver a própria posição no mapa é outra escolha: só com permissão, e não mostra nada ao cliente nem à loja. Ela pode ir à Geoapify para
          traçar o trajeto (veja &ldquo;Rota no mapa da entrega&rdquo;, abaixo), e dá para tirar a permissão no navegador quando quiser.
        </li>
        <li>
          <b>Pedido oferecido a quem entrega:</b> quando a loja escolhe quem vai entregar, guardamos se a pessoa aceitou ou disse que não pode, a
          hora, o valor combinado e o ponto do endereço no mapa. Só a loja daquele pedido vê quem não pode. Tudo isso é apagado quando o pedido é
          entregue ou cancelado. O que sobrar de pedido encerrado sai em até 2 dias, e o de pedido que ficou aberto, em cerca de 30 dias.
        </li>
        <li>
          <b>Gastos e ganhos de quem entrega:</b> as anotações de dinheiro feitas no Vitraa Entrega, o app de quem entrega. Só quem anotou vê, e elas saem quando
          a pessoa apaga a anotação ou a conta. Os km e os lembretes da moto, em Minha moto, seguem a mesma regra. Com eles, o app calcula os km de hoje
          e avisa essa mesma pessoa no celular, se ela permitiu.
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
          até 90 dias; sem conta, só com um código derivado do endereço IP; depois disso servem só para estatística e são apagadas em até 1
          ano), as visitas e os cliques nas lojas (WhatsApp, cupons, favoritas,
          destaques), contados por loja e sem identificar você, e, no site, páginas vistas e tempo de carregamento medidos sem
          cookies (Vercel Web Analytics e Speed Insights).
        </li>
        <li>
          <b>Pedidos de loja nova:</b> quando você toca em &ldquo;Quero essa loja no Vitraa&rdquo;, guardamos o que você
          procurava, a cidade escolhida ou escrita e um código derivado do endereço IP (sem o IP e sem a sua conta), para contar
          cada pessoa uma vez só. O código é apagado 90 dias depois da última vez que você pediu a mesma loja, e o pedido, em
          até 1 ano. A comerciantes mostramos
          só o que foi procurado, a cidade e quantas pessoas procuraram, nunca quem.
        </li>
        <li>
          <b>Segurança e erros:</b> o endereço IP é usado para limitar abusos (excesso de tentativas de login, cadastro e
          outras ações). Guardamos só um código derivado dele, durante a janela de cada limite (de minutos a
          um dia), e uma faxina diária apaga as janelas vencidas. A exceção é o aceite na{" "}
          <a href="#motoboys" className="font-medium text-coral hover:underline">
            rede de motoboys
          </a>
          , em que o IP fica cifrado, como prova. O limite diário da rota no mapa não usa o IP:
          guarda códigos derivados da sua conta, do pedido e da loja, com a quantidade de usos, apagados em até 2 dias.
          Erros
          do app são registrados (página e mensagem do erro) e apagados em 30 dias.
        </li>
        <li>
          <b>Avisos no celular:</b> se você permitir as notificações, guardamos o endereço de entrega dos avisos que o seu
          navegador cria (um identificador do aparelho no serviço de notificações do Google, da Apple ou da Mozilla). Os avisos
          de um pedido, de um orçamento ou de uma matrícula param quando ele termina; se o serviço costuma se repetir, guardamos esse endereço por
          mais uns dias, até o lembrete “Hora de voltar?” ou o do próximo horário do seu pacote (no máximo 104 dias). Com as notificações permitidas, guardamos também a loja e a
          quantidade de itens da sacola que ficou esperando, por até 30 dias, para lembrar você dela.
        </li>
        <li>
          <b>Rede de motoboys:</b> só de quem se cadastra ou contrata por ela. Veja{" "}
          <a href="#motoboys" className="font-medium text-coral hover:underline">
            o que guardamos e por quanto tempo
          </a>
          .
        </li>
        <li>
          <b>Atendimento:</b> as mensagens que você manda para o nosso e-mail de atendimento (nome, e-mail, assunto e texto).
        </li>
        <li>
          <b>No aparelho:</b> um cookie de sessão para manter você conectado e, no próprio navegador, a sacola, seu nome, WhatsApp
          e endereço para o próximo pedido, as buscas recentes e preferências da tela. As últimas páginas que você abriu (inclusive seus pedidos e seu perfil) também ficam guardadas nele, por até 7 dias, para abrir sem internet. Ao sair da conta, as páginas guardadas, a sacola, seus dados e as buscas saem deste aparelho. Não usamos cookies de publicidade.
          No app de quem entrega, ficam a ordem das entregas (só os códigos dos pedidos), o app de rota escolhido e se a voz está ligada. Ficam também as escolhas sobre a posição, que são apagadas ao sair da conta, junto com essa ordem.
          No cadastro de motoboy, o que você ainda não enviou fica neste aparelho por 24 horas, para continuar de onde parou: nome, nascimento, WhatsApp, cidades, validade da CNH, moto, placa, valores e as respostas de sim ou não.
          Sai ao enviar o cadastro e ao sair da conta; vencido, não é mais usado e é apagado na próxima vez que o app abrir. CPF, CNPJ do MEI, fotos e documentos não ficam no aparelho.
        </li>
      </ul>

      <h2>Para que usamos</h2>
      <ul>
        <li>Enviar o seu pedido, orçamento ou matrícula à loja escolhida e mostrar o andamento a você.</li>
        <li>Manter sua conta, histórico, favoritas, cupons e cartões fidelidade.</li>
        <li>
          Dar o desconto de “Indique um amigo”: quem convida e quem aceita veem o primeiro nome um do outro, e a loja vê os dois.
        </li>
        <li>
          Mandar avisos no celular (só se você permitir) e e-mails sobre a sua conta. Se um pedido seu muda e o aviso não chega ao celular, podemos
          avisar no e-mail da conta.
        </li>
        <li>Mostrar resultados de busca melhores e métricas de visitas às lojas.</li>
        <li>Saber que lojas faltam em cada cidade e convidar comerciantes para o app.</li>
        <li>Aproximar lojas e motoboys, conferir o cadastro de quem se oferece e guardar a prova do que os dois combinaram.</li>
        <li>Responder às mensagens enviadas ao atendimento.</li>
        <li>
          Verificar lojas novas antes de aparecerem no app, para proteger os clientes de cadastros falsos (legítimo interesse).
        </li>
        <li>
          Prevenir fraudes e abusos (limite de tentativas, bloqueio de contas e o{" "}
          <a href="#codigo" className="font-medium text-coral hover:underline">
            código de conta excluída
          </a>
          ) e corrigir erros do app.
        </li>
      </ul>

      <h2>Com quem compartilhamos</h2>
      <ul>
        <li>
          Com a loja do pedido: ela vê nome, WhatsApp, endereço, itens, suas respostas e observações para preparar e entregar.
          A loja pode dar acesso à equipe dela: o atendente vê os pedidos, e o entregador vê só o nome, o telefone, o endereço e
          os itens das entregas passadas para ele, até concluir. O entregador pode ser da equipe ou um motoboy contratado para o dia,
          e o acesso do contratado acaba sozinho depois do horário combinado. A loja também vê se os avisos do pedido chegam a você pelo
          celular, pelo WhatsApp ou por e-mail, sem ver qual é o seu e-mail. Não vendemos seus dados.
        </li>
        <li>
          Com a loja a que você pede orçamento: ela e o atendente dela veem o texto, as fotos, seu nome e seu WhatsApp para
          responder.
        </li>
        <li>
          Com a escola em que você pede matrícula ou aula experimental: ela e o atendente dela veem esses dados para responder e
          organizar as aulas.
        </li>
        <li>
          Com a agenda da loja: se a loja liga a agenda de atendimentos (Google Agenda ou link de agenda), os pedidos que ela
          aceita aparecem na agenda dela com o seu nome, WhatsApp, os itens do pedido, suas respostas e observações e, no
          atendimento em domicílio, o endereço. Em farmácia e saúde, o WhatsApp, as respostas e as observações não vão para a agenda. Pedido cancelado é retirado da agenda. No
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
          OpenStreetMap; a busca de bairro consulta os Correios pelo ViaCEP (só cidade e nome do bairro). Os mapas da
          entrega na tela do cliente e da loja vêm do OpenStreetMap, que recebe do aparelho de quem olha o endereço IP e a região mostrada, sem a posição exata, o nome ou o
          pedido. O mapa do app de quem entrega vem do OpenFreeMap (Hyperknot Software, da Hungria) ou, se ele não carregar ou a economia de dados estiver ligada, do OpenStreetMap, e quem fornece recebe
          esses mesmos dados. Para mostrar no mapa um pedido oferecido a quem entrega, o nosso servidor manda ao OpenStreetMap a rua, o número, a cidade e o
          estado da entrega. O bairro e os campos de nome, telefone, complemento e referência não vão.
        </li>
        <li>
          Google Maps e Waze: quando quem entrega toca na rota, o Google Maps ou o Waze, o que a pessoa escolher, abre com o endereço da entrega. Quando o cliente ou a
          loja toca em &ldquo;Abrir no mapa&rdquo;, o Google Maps abre com a última posição de quem entrega. Sem o toque, esses links não mandam nada.
        </li>
        <li>
          <b>Rota no mapa da entrega:</b> para mostrar o trajeto pelas ruas a quem entrega e ao cliente, o nosso servidor manda à Geoapify a rua,
          o número, a cidade e o estado da entrega, o ponto da loja no mapa (ou o endereço dela) e, se a pessoa permitiu, a posição exata de
          quem entrega. Não vão os campos de nome, telefone, bairro, complemento e referência, nem o endereço IP de quem usa o app. Não
          guardamos o trajeto nem a posição usada só para ele. O ponto do endereço fica na memória do servidor por até 30 minutos e, de cada
          pedido, fica quantas vezes a rota foi pedida e a hora da última, por no máximo 30 dias. A Geoapify é da empresa KEPTAGO LTD, do
          Chipre. Segundo ela, os dados de cada consulta ficam guardados em geral por até 24 horas e, em caso de uso suspeito, por até 2 meses. Veja a{" "}
          <a href="https://www.geoapify.com/privacy-policy/" target="_blank" rel="noopener noreferrer" className="font-medium text-coral hover:underline">
            Política de Privacidade da Geoapify
          </a>
          . Quando a rota não vem, o mapa aparece sem o trajeto.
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
              Rede de motoboys: os documentos do cadastro de motoboy (a CNH e, se mandar, foto do perfil, curso e documento da
              moto) são lidos por IA para conferir os dados. Veja{" "}
              <a href="#motoboys" className="font-medium text-coral hover:underline">
                rede de motoboys
              </a>
              .
            </li>
            <li>
              Fotos de avaliações: antes de aparecer na página da loja, a foto é conferida por IA. Se houver dúvida, uma pessoa
              da equipe decide.
            </li>
            <li>
              Fotos dos produtos à venda: a IA vê se a foto é uma arte com texto, para a página inicial mostrar antes as fotos limpas.
              Só a foto é enviada.
            </li>
            <li>
              Ferramentas do painel do lojista: a leitura de fotos de cardápio ou produtos para cadastrar itens, a leitura das
              fotos de peças novas (junto com os nomes das seções), a frase escrita na busca de Peças, só quando o app não entende
              sozinho (junto com nome, seção, tamanhos, cores, preço e quantidade das peças; antes de mandar, o app tira da frase
              o que parece nome ou telefone de cliente), a leitura da
              arte ou da frase que a loja manda para preencher uma promoção (junto com os nomes das seções e dos itens dela), o
              enquadramento automático de logo, capa e banner, a conferência do ramo digitado no cadastro da empresa, a
              conferência do jeito de cobrar dos itens (nome, descrição, preço, opções e perguntas do item) e o assistente do
              cadastro (o que a loja conta sobre o que vende ou faz, as dúvidas e respostas dela, a sugestão que está na tela com os
              preços, a categoria, a profissão, os nomes das seções e dos itens, o jeito de cobrar que ela já usa e as ordens que ela escreve
              para mudar preço, item, agenda ou horário).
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
          OpenStreetMap, do OpenFreeMap e da Geoapify, no Reino Unido e na União Europeia), com as medidas de segurança exigidas pela LGPD.
        </li>
        <li>Com autoridades, quando a lei ou uma ordem judicial exigir.</li>
      </ul>

      <h2 id="clientes" className="scroll-mt-24">Lista de clientes da loja</h2>
      <p>
        Quem presta serviço ou faz encomendas vê no painel uma lista de quem pediu pelo {s.platformName} no último ano: nome, WhatsApp, última vez e quantas vezes veio. A
        lista sai dos próprios pedidos.
      </p>
      <ul>
        <li>
          A loja pode anotar o que ajuda no atendimento, como o corte, a cor, uma alergia, a placa do carro ou o endereço do serviço, e também cadastrar à mão quem
          ela já atende. Quem decide o que anotar é a loja, que só pode guardar o que você autorizou.
        </li>
        <li>As anotações ficam cifradas no banco. Sem cifra ficam o nome, o WhatsApp, o dia de voltar e o dia em que a loja chamou.</li>
        <li>Em saúde e advocacia não há anotações, e a lista não mostra qual foi o serviço.</li>
        <li>
          Só a conta da dona da loja abre essa lista. O {s.platformName} não usa as anotações para mais nada: elas não vão para inteligência artificial, propaganda,
          avisos nem e-mail.
        </li>
        <li>
          As anotações ficam até a loja apagar ou sair do {s.platformName}. Se você excluir a sua conta, as que têm o WhatsApp dos seus pedidos são apagadas junto. Para
          ver, corrigir ou apagar antes, fale com a loja ou com a gente.
        </li>
      </ul>

      <h2 id="pacientes" className="scroll-mt-24">Fichas de pacientes</h2>
      <p>
        Nutricionistas podem guardar no {s.platformName} a ficha de quem atendem: nome, WhatsApp, medidas, saúde, plano alimentar, consultas e relatórios.
        Quem decide o que anotar, por quanto tempo guardar e para quem enviar é a profissional. O {s.platformName} guarda em nome dela.
      </p>
      <ul>
        <li>
          No app, só a conta da profissional abre as fichas. A equipe do {s.platformName} não tem tela para isso. Saúde, medidas, avaliações, planos, respostas e
          relatórios ficam cifrados no banco, e a chave fica no sistema do {s.platformName}.
        </li>
        <li>
          Sem cifra ficam o nome, o WhatsApp, as consultas (dia, hora, tipo e se a pessoa veio), a data de voltar, as datas dos registros e o acompanhamento por mês
          (nome do pacote, duração, começo, fim e quantas consultas).
        </li>
        <li>
          O {s.platformName} não usa as fichas para mais nada: elas não vão para inteligência artificial, propaganda nem Google Agenda. O pedido feito pelo app
          continua um pedido comum: a loja e quem atende nela veem o nome, o WhatsApp e o serviço, e a agenda ligada ao Google recebe o nome e o serviço.
        </li>
        <li>
          Nada do que está escrito na ficha vai em aviso no celular. No dia de voltar, só quem marcou pelo app a última consulta
          concluída, e ligou os avisos, pode receber um lembrete, sem o nome dela nem o assunto.
        </li>
        <li>
          O relatório é uma cópia que ela envia por um link secreto, que vale 7 dias. Ela vê quando ele foi aberto e pode cancelar antes. O PDF que você salvar é seu
          e não some com o link.
        </li>
        <li>
          Se você marca horário com ela pelo app, a ficha pode nascer com o seu nome e WhatsApp. Se ela pede, ou se você toca
          em &ldquo;Adiante seu atendimento&rdquo; no seu pedido, você responde sobre a sua saúde por um link secreto, que vale 7 dias e um envio só. Guardamos com as respostas o texto
          que você aceitou. Só ela vê as respostas. De menor de idade, quem responde é o responsável, e o link mostra o primeiro nome da pessoa.
        </li>
        <li>
          Ela pode baixar uma cópia das fichas. Esse arquivo sai sem cifra e fica no aparelho dela, por conta dela.
        </li>
        <li>
          As fichas não têm prazo para sumir sozinhas. Se a profissional exclui a conta, são apagadas junto. Se a loja dela sai do app por outro motivo, em {CLIENTS_KEEP_DAYS} dias:
          até lá, ela só pode baixar a cópia, e os links que enviou param na hora.
          Se você exclui a sua conta, a ficha continua com a profissional.
        </li>
        <li>
          Para ver, corrigir ou apagar a sua ficha, fale com a profissional. Ela pode ter o dever de guardar uma parte. No painel, ela só apaga ficha vazia: com
          consulta, avaliação, plano, relatório ou resposta, ela pode arquivar, mas os dados continuam guardados. Se precisar de ajuda, fale com <LegalContact s={s} />.
        </li>
      </ul>

      <h2 id="motoboys" className="scroll-mt-24">Rede de motoboys</h2>
      <NotOpenYet mode={net.mode} />
      <ul>
        <li>
          <b>Cadastro do motoboy:</b> nome, CPF, nascimento, cidade, WhatsApp, validade da CNH, se tem moto e bolsa e, se você informar, foto, dados da moto, MEI,
          valores, os dias e horários em que costuma trabalhar, seguro e INSS. Também o contato de emergência e a chave Pix. CPF, contato de emergência e chave Pix ficam cifrados. Da loja, guardamos o nome e o CPF (cifrado) de quem assina por ela.
        </li>
        <li>
          <b>Documentos:</b> a CNH e, se mandar, o certificado do curso e o documento da moto. Ficam cifrados. Só o
          sistema de conferência e, quando precisa, uma pessoa do {s.platformName} abrem, e cada abertura por uma pessoa fica registrada. {DOCS_DELETE_TEXT} {DB_HISTORY_TEXT} A loja nunca recebe esses arquivos, e não
          guardamos o número da CNH. Antes do envio, o próprio aparelho avisa se a foto parece escura, clara demais, pequena ou tremida. Essa conta não sai dele, e quem decide enviar é você.
        </li>
        <li>
          <b>Conferência:</b> {AI_CHECK_TEXT} As imagens vão para a Anthropic só para essa leitura. O sistema compara CPF, nome,
          nascimento, validade, categoria A e EAR com o que você digitou, e então aprova ou pede correção. Ele não
          compara rostos nem faz reconhecimento facial, e nunca recusa ninguém: na suspeita de documento falso, decide uma pessoa;
          quando não dá para ler, pedimos outro arquivo e, depois de {MAX_FIXES} pedidos, decide uma pessoa. Se só faltava mandar arquivos de novo, o cadastro volta sozinho para a conferência quando o último arquivo chega, com o aceite que você já deu. Se a CNH mostra menos de 21 anos ou menos de 2 anos de habilitação na categoria A, o sistema responde sozinho que ainda não dá para entrar e, depois disso, quem confere os próximos envios é uma pessoa. Se ela estava vencida, sem EAR ou sem categoria A, a CNH nova segue na conferência automática, a não ser que o CPF ou o nascimento tenha mudado ou não batesse com o digitado: aí confere uma pessoa. Não concorda com uma resposta dele? Toque em &ldquo;Quero que uma pessoa confira&rdquo;. A conferência costuma levar poucos minutos e, quando precisa de uma pessoa, {ANSWER_BY}.
        </li>
        <li>
          <b>Na Anthropic:</b> ela não usa essas imagens para treinar seus modelos e apaga em até 30 dias. Pode guardar por mais tempo se a lei
          exigir ou para apurar uso indevido do serviço dela.
        </li>
        <li>
          <b>O que fica guardado da conferência:</b> o resultado de cada item (bateu, não bateu, não deu para ler), o motivo, sinais de que
          um arquivo parece alterado, a data da conferência, o nome do sistema e a validade da CNH. Se for o caso, também qual exigência a CNH não cumpria (idade, tempo de habilitação ou documento), sem a data de nascimento nem a da habilitação. O resto do que foi lido não é guardado.
        </li>
        <li>
          <b>Antes de contratar:</b> as lojas liberadas na rede veem nome, foto (se houver), cidades, validade da CNH, se tem moto e bolsa, os valores
          pedidos, os dias e horários em que costuma trabalhar (se marcou), o que foi conferido, o que falta e o histórico na rede (dias, faltas e se chamariam de novo). O motoboy vê
          o nome e o endereço da loja, os dias, os valores e o histórico de pagamento dela.
        </li>
        <li>
          <b>Ao fechar o contrato:</b> a loja recebe nome completo, CPF, MEI, WhatsApp, placa e contato de emergência do motoboy e,
          para pagar, a chave Pix. O motoboy recebe o CPF ou CNPJ e o WhatsApp da loja, e o nome e o CPF de quem assina.
        </li>
        <li>
          <b>Prova do aceite:</b> ao enviar ou aceitar uma proposta, guardamos quem aceitou, quando, o endereço IP e o navegador.
          O contrato, o IP e o navegador ficam cifrados.
        </li>
        <li>
          <b>Queixas:</b> quem é citado sabe o tipo do relato, nunca quem relatou.
        </li>
        <li>
          <b>Prazos:</b>
          <ul className="mt-1.5">
            <li>Cadastro não terminado: 30 dias. Não aprovado: 6 meses.</li>
            <li>Vaga e proposta sem contrato: 90 dias.</li>
            <li>Contrato, aceites, dias, acertos e avaliações: 5 anos depois do último dia.</li>
            <li>Queixa e defesa: 2 anos depois de encerradas.</li>
            <li>Registro de quem abriu um documento: 12 meses.</li>
            <li>Fraude: só um código do CPF, por 2 anos, para impedir novo cadastro.</li>
            <li>
              Conta excluída com documento sob suspeita ou caso grave em aberto: só um código do CPF, por até 90 dias, e nesse prazo ele não
              entra em um novo cadastro. Se era caso grave, o código sai antes se o caso for encerrado sem fraude.
            </li>
            <li>
              Conta excluída com uma exigência da CNH em aberto (idade, tempo de habilitação ou CPF e nascimento que não batiam ou mudaram):
              só um código do CPF, por até 90 dias. Ele não diz qual era a exigência e não impede um novo cadastro: só faz uma pessoa
              conferir. Se ela aprovar, o código é apagado.
            </li>
            <li>O resto do cadastro: até você excluir a conta.</li>
          </ul>
        </li>
        <li>
          <b>Nova análise:</b> não foi aprovado ou saiu da rede por decisão nossa? Peça em até {APPEAL_DAYS} dias, na tela do seu
          cadastro. Uma pessoa responde em até 5 dias úteis.
        </li>
      </ul>

      <h2>Por quanto tempo</h2>
      <p>
        Enquanto sua conta estiver ativa e pelo tempo necessário para obrigações legais. Pedidos feitos sem conta ficam
        acessíveis só por quem tem o link do pedido. Pedidos de orçamento são apagados com as fotos depois de 90 dias sem
        mudança; os aceitos, depois de 1 ano. Matrículas recusadas ou canceladas e aulas experimentais são apagadas depois de 1
        ano; os dias e horários em que você pode fazer as aulas saem antes, assim que o pedido termina. O pedido de matrícula
        ainda sem resposta, ou na lista de espera, fica até a escola responder ou você cancelar, pela sua conta ou pelo link
        do pedido. A matrícula de quem estuda ou já estudou fica com a escola até ela apagar ou você excluir a conta. Os prazos menores (IP, erros, localização, entrega), os das fichas de pacientes, os das anotações de clientes e os da rede de motoboys estão descritos acima.
        Depois que a conta é excluída, em alguns casos fica por 12 meses um{" "}
        <a href="#codigo" className="font-medium text-coral hover:underline">
          código que não mostra os seus dados
        </a>
        .
      </p>

      <h2 id="codigo" className="scroll-mt-24">Código de conta excluída</h2>
      <p>
        Quando uma conta é excluída ou uma loja barrada sai do app, guardamos por 12 meses um código embaralhado de alguns dados,
        só nos casos abaixo. O código não mostra os dados, não aparece para as lojas e não serve para propaganda. Ele só é
        comparado com os dados de quem usa o app com conta, faz um pedido ou tem loja, para evitar golpe e uso repetido de cupom
        e de indicação (legítimo interesse).
      </p>
      <ul>
        <li>
          <b>Quem já comprou pelo app:</b> código do WhatsApp e do e-mail da conta e do WhatsApp usado nos pedidos, para cada
          loja em que comprou e cada cupom de uso único que usou. Quem volta com uma conta nova não repete cupom de primeira
          compra ou de uso único, nem conta como amigo novo em &ldquo;Indique um amigo&rdquo;. O cupom é recusado na hora, e o
          pedido pode ser feito sem ele.
        </li>
        <li>
          <b>Loja suspensa ou recusada:</b> código do CPF ou CNPJ, do WhatsApp, do telefone e do e-mail, da loja e do dono. Se um
          cadastro novo bater com o código, ele não é aprovado nem recusado pelo sistema: uma pessoa da equipe analisa e decide.
        </li>
        <li>
          <b>Loja que sai em situação normal:</b> não guardamos código da loja. Se o dono também comprava pelo app, vale o
          primeiro caso.
        </li>
      </ul>
      <p>
        Depois de 12 meses, o código é apagado sozinho. Acha que houve engano, por exemplo porque o seu número já foi de outra
        pessoa? Peça a revisão: <LegalContact s={s} />. No cadastro de loja, uma pessoa revê e decide. No cupom, ajudamos você a
        combinar outro desconto com a loja.
      </p>

      <h2>Seus direitos</h2>
      <p>
        Você pode corrigir seus dados em Perfil, tirar pedidos do seu histórico em Meus pedidos e excluir a conta você
        mesmo em Perfil › Segurança (lojista também em Minha conta, no painel). Ao excluir, apagamos cadastro, favoritas,
        avaliações, cartões fidelidade, pedidos de orçamento (com as fotos), matrículas e avisos no celular; os pedidos ficam no histórico da loja (obrigação fiscal e
        financeira), mas sem seu nome, telefone, endereço, observações e respostas. O perfil de motoboy também é
        apagado; os contratos fechados ficam cifrados até o prazo deles. Em alguns casos fica, por 12 meses, um{" "}
        <a href="#codigo" className="font-medium text-coral hover:underline">
          código que não mostra os seus dados
        </a>
        . Se não conseguir entrar, veja{" "}
        <Link href="/excluir-conta" className="font-medium text-coral hover:underline">
          como excluir sua conta
        </Link>{" "}
        sem o app. Para pedir acesso aos dados, saber com quem foram compartilhados ou tirar outra dúvida, fale com{" "}
        <LegalContact s={s} />. Você também pode reclamar à Autoridade Nacional de Proteção de Dados (ANPD).
      </p>
    </LegalPage>
  );
}
