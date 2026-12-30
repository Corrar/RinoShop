import { ANSWER_BY, DOOR_TEXT, PERSON_TEXT, SEAL_TEXT } from "./courier/rules";
import { AI_CHECK_TEXT, DOCS_DELETE_TEXT } from "./legal";
import { SERVED_CITIES_UF_TEXT } from "./served-cities";

/**
 * Perguntas frequentes da página /ajuda. Texto puro (sem HTML) para servir à página e aos
 * dados estruturados do Google (FAQPage). Cada resposta segue a regra real do app:
 * mudou a regra, mude o texto aqui.
 */

export type HelpOptions = {
  platformName: string;
  /** cobrança ligada no admin: deixa de ser "grátis no lançamento" */
  billingEnabled: boolean;
  /** botão da Carteira do Google ligado (chaves na Vercel) */
  walletEnabled: boolean;
  /** "Esqueci minha senha" manda link por e-mail; desligado, o suporte manda pelo WhatsApp */
  emailEnabled: boolean;
  /** rede de motoboys fora do OFF: a seção dela aparece */
  courierNetwork?: boolean;
};

export type HelpItem = { q: string; a: string; link?: { href: string; label: string } };
export type HelpSection = { id: string; title: string; items: HelpItem[] };

export function helpFaq({ platformName: p, billingEnabled, walletEnabled, emailEnabled, courierNetwork = false }: HelpOptions): HelpSection[] {
  return [
    {
      id: "pedidos",
      title: "Pedidos",
      items: [
        {
          q: "Como faço um pedido?",
          a: "Escolha a loja, coloque os itens na sacola e toque em “Pedir pelo WhatsApp” (ou “Fazer pedido”, se a loja não tiver WhatsApp). O pedido chega na hora no painel da loja, o WhatsApp dela abre com a mensagem pronta para você tocar em Enviar, e você acompanha cada etapa pela tela do pedido.",
        },
        {
          q: "Preciso criar uma conta para pedir?",
          a: "Não. Basta informar seu nome e seu WhatsApp na sacola. Com uma conta você junta selos do cartão fidelidade e vê seus pedidos em qualquer aparelho.",
        },
        {
          q: "Como acompanho meu pedido?",
          a: "Depois de enviar, toque em “Acompanhar pedido”. Seus pedidos também ficam em Pedidos, no menu. Deixe os avisos ligados ao enviar, ou toque em “Avisar no celular” na tela do pedido, para saber quando a loja aceitar, terminar, despachar ou cancelar." + (emailEnabled ? " Sem avisos no celular, quem entrou com Google ou Apple recebe um e-mail quando o pedido fica pronto, sai para entrega ou é cancelado." : ""),
          link: { href: "/pedidos", label: "Ver meus pedidos" },
        },
        {
          q: "Posso cancelar um pedido?",
          a: "Pode, enquanto a loja ainda não aceitou: abra o pedido e toque em “Cancelar pedido”. Depois que a loja aceitar, combine o cancelamento direto com ela pelo WhatsApp.",
        },
        {
          q: "Como peço um orçamento?",
          a: "Na página da loja, toque em “Pedir orçamento”. O botão aparece em boa parte de quem presta serviço e em loja que ainda não cadastrou produtos. Conte o que você precisa, diga para quando e mande até 3 fotos, se ajudar. A loja responde com preço e prazo, e você aceita ou recusa pelo app. O pagamento é combinado direto com ela. Saúde e farmácia, loja “sob consulta” e salão ou banho e tosa com tudo em preço fixo não têm o botão: fale com a loja pelo WhatsApp.",
        },
        {
          q: "Tive um problema com o pedido. O que faço?",
          a: `Atraso, item errado, troca ou garantia: fale primeiro com a loja pelo WhatsApp que aparece na tela do pedido, porque a venda e a entrega são feitas por ela. Se a loja não responder, fale com o ${p} pelos contatos desta página. Na página da loja também existe a opção “Denunciar loja”, e em cada item, “Denunciar item”.`,
        },
      ],
    },
    {
      id: "pagamento",
      title: "Pagamento e entrega",
      items: [
        {
          q: "Como pago o pedido?",
          a: `Direto para a loja, por Pix, cartão ou dinheiro, na entrega ou na retirada. A sacola mostra só as formas que aquela loja aceita. O ${p} não cobra nada do cliente e não recebe o valor do pedido.`,
        },
        {
          q: "Posso mudar a forma de pagamento na entrega?",
          a: "Pode, se a loja aceitar a forma nova e você ainda não avisou que pagou no Pix. Fale com quem entrega: a troca é feita no app e a loja recebe um aviso. O valor não muda. No Pix, a chave da loja aparece na tela do pedido, se ela tiver cadastrado, e é a loja que confirma se caiu.",
        },
        {
          q: "Quem faz a entrega?",
          a: "A própria loja, com alguém da equipe ou um entregador que ela chamou. A taxa e o tempo de entrega são definidos por ela e aparecem na página da loja e na sacola, antes de você enviar o pedido.",
        },
        {
          q: "Para que serve o código de entrega?",
          a: "Para confirmar que o pedido chegou a você. Quando a loja aceita a entrega, aparecem 6 números na tela do pedido. Diga o código a quem entrega só com o pedido na mão. Ele não aparece no painel da loja nem para quem entrega.",
        },
        {
          q: "Não tenho o código na hora, e agora?",
          a: "Abra a tela do pedido: o código fica lá até a entrega. Se não der, quem entrega pede para a loja confirmar a entrega. Se o pedido ficar com outra pessoa, como um vizinho ou a portaria, quem entrega anota com quem ficou e você vê na tela do pedido.",
        },
        {
          q: `Em quais cidades o ${p} funciona?`,
          a: `Em ${SERVED_CITIES_UF_TEXT}. Escolha a sua cidade no topo do site para ver as lojas dela.`,
        },
      ],
    },
    {
      id: "fidelidade",
      title: "Cupons e cartão fidelidade",
      items: [
        {
          q: "Como uso um cupom?",
          a: "Os cupons aparecem na página de cada loja e na aba Cupons. Na sacola, escolha o cupom antes de enviar o pedido. A loja define as regras de cada um, como valor mínimo e validade. Já a promoção do dia não precisa de nada: o desconto entra sozinho.",
          link: { href: "/cupons", label: "Ver cupons" },
        },
        {
          q: "Como funciona o cartão fidelidade?",
          a: "Nas lojas com cartão fidelidade, cada pedido concluído vale um selo. Ao completar os selos, você ganha o prêmio da loja e usa no próximo pedido, direto na sacola. Para juntar selos, peça com a sua conta. Pediu sem entrar? Abra a tela do pedido e toque em “Guardar”: ele vai para a sua conta e vale o selo (até 30 dias depois de concluído).",
        },
        {
          q: "Como avalio uma loja?",
          a: "Pediu pelo app? Quando o pedido for concluído, toque nas estrelas em Meus pedidos. Comprou no balcão? Aponte a câmera para o QR code de avaliação da loja, toque nas estrelas e entre na sua conta. Em barbearia, salão e outros serviços não precisa de pedido: abra a página da loja, vá em Avaliações e dê sua nota.",
        },
        ...(walletEnabled
          ? [
              {
                q: "Posso guardar o cartão fidelidade na Carteira do Google?",
                a: "Pode, no Android: toque em “Adicionar à Carteira do Google” na página da loja ou no seu Perfil. O cartão se atualiza sozinho a cada selo e avisa quando o prêmio for liberado.",
              },
              {
                q: "O cartão aparece sozinho quando passo perto da loja?",
                a: "Pode aparecer, no Android, para quem guardou o cartão na Carteira do Google. No celular, abra Configurações › Apps › Carteira do Google › Permissões › Localização, escolha “Permitir o tempo todo” com “Local exato” ligado e deixe as notificações da Carteira ligadas. Quem confere se você está perto é o Google: o Vitraa e a loja não recebem sua localização.",
              },
            ]
          : []),
      ],
    },
    {
      id: "conta",
      title: "Sua conta",
      items: [
        {
          q: "Esqueci minha senha. Como entro?",
          a: emailEnabled
            ? "Na tela de entrar, toque em “Esqueci minha senha” e siga o link que chega no seu e-mail."
            : "Na tela de entrar, toque em “Esqueci minha senha”: o suporte envia um link seguro pelo WhatsApp.",
          link: { href: "/esqueci-senha", label: "Trocar a senha" },
        },
        {
          q: "Como excluo minha conta?",
          a: "Entre na sua conta e vá em Perfil › Segurança › Excluir conta. A página Excluir conta, no rodapé do site, mostra o passo a passo, o caminho para quem não consegue entrar, o que é apagado e o que fica. Se você já comprou pelo app, guardamos por 12 meses um código do seu e-mail, do seu WhatsApp e do usado nos pedidos, que não mostra os dados, para evitar uso repetido de cupom.",
          link: { href: "/excluir-conta", label: "Excluir conta" },
        },
        {
          q: "Como vocês usam os meus dados?",
          a: "Para fazer o pedido chegar à loja, para o app funcionar e para evitar golpes. Os detalhes estão na política de privacidade.",
          link: { href: "/privacidade", label: "Política de privacidade" },
        },
      ],
    },
    {
      id: "lojistas",
      title: "Para lojistas",
      items: [
        {
          q: `Como coloco meu negócio no ${p}?`,
          a: "Toque em “Cadastre seu negócio” e preencha os dados da loja. Depois de uma verificação rápida a loja entra no ar e os pedidos chegam no painel.",
          link: { href: "/cadastro/empresa", label: "Cadastrar meu negócio" },
        },
        {
          q: "Quanto custa?",
          a: billingEnabled
            ? "Existe o plano Grátis e planos pagos com mais produtos e cupons. Os valores aparecem em Plano, no painel da loja. Não há comissão sobre os pedidos."
            : `Durante o lançamento o ${p} é gratuito para as lojas: sem mensalidade e sem comissão sobre os pedidos.`,
        },
        {
          q: "Não sei como cadastrar o que eu vendo ou faço. Quem me ajuda?",
          a: "O Assistente. 1. No painel, abra Assistente e conte com as suas palavras o que você vende ou faz, como “faço bolo de festa e vendo fatia na sexta”. 2. Se faltar algo, ele pergunta: toque numa resposta ou siga sem responder. 3. Ele mostra os itens montados e o motivo de cada jeito de cobrar. Confira, complete o que faltar e toque em “Colocar na loja”. Se o melhor for mostrar trabalhos, abrir a agenda ou anunciar veículos, ele leva você até a tela certa. O Assistente não inventa preço, e do que ele montou nada entra na loja sem você tocar no botão.",
          link: { href: "/painel/assistente", label: "Abrir o Assistente" },
        },
        {
          q: "O Assistente também faz mudanças na loja?",
          a: "Sim. No painel, abra Assistente e escreva a ordem, como “a consulta agora é 200” ou “fecho sexta à tarde”. Ordem clara ele faz na hora e mostra o antes e o depois. Para mexer em tudo, escreva “aumenta tudo 10%”: ele mostra cada preço e só muda com o seu toque. Mudou de ideia? Toque em “Desfazer” ou escreva “desfaz”. Com dúvida, ele pergunta. Ele muda preço, tempo, nome, itens à mostra, agenda e horário. Ele não apaga, não cobra e não manda mensagem para cliente. Não escreva ali dado de saúde nem nome de paciente.",
          link: { href: "/painel/assistente", label: "Abrir o Assistente" },
        },
        {
          q: "O painel muda conforme a minha profissão?",
          a: "Sim. No painel, abra Minha loja, depois “Agenda e serviço”, e escolha em “Profissão”. O menu, os atalhos e os exemplos passam a ser os da sua área. Nutricionista ganha também Pacientes, com ficha, avaliação, plano e relatório. A parte de fichas ainda é só para nutricionista. Se a sua profissão não está na lista, toque em “Outra”.",
          link: { href: "/painel/loja?secao=servico", label: "Escolher a profissão" },
        },
        {
          q: "Como cadastro um item com vários sabores?",
          a: "Cadastre um item só, com a lista de sabores dentro dele. Se o preço é o mesmo, coloque o preço e crie o grupo Sabor em “Opções e adicionais”, dizendo quantos o cliente pode escolher. Se cada sabor tem um preço, responda “Sim, muda” em “O preço muda pelo sabor?”. Escrito só na descrição, o cliente não consegue tocar e escolher.",
          link: { href: "/painel/produtos", label: "Abrir meus itens" },
        },
        {
          q: "Quando usar sob orçamento?",
          a: "Quando o preço só dá para saber depois de conversar: bolo decorado, festa, reforma ou projeto. O cliente conta o que quer e você responde com o valor. Se o item tem um preço certo, como uma fatia de bolo, use preço fixo: o cliente vê o valor e já pede. O que sai por cento, por kg ou por hora também tem o jeito próprio em “Como você cobra?”.",
          link: { href: "/painel/produtos", label: "Abrir meus itens" },
        },
        {
          q: "Como recebo os pedidos?",
          a: "No painel da loja, em Pedidos. Ative as notificações no painel para ser avisado na hora em que um pedido chega.",
          link: { href: "/painel", label: "Abrir o painel" },
        },
        {
          q: "Preciso avisar o cliente quando o pedido fica pronto?",
          a: "Só quando o pedido pronto mostra “Avisar pelo WhatsApp”: a mensagem já vai escrita, com o link do pedido. Nos outros, o cliente recebe o aviso sozinho quando você muda o pedido no painel.",
        },
        {
          q: "Como faço uma promoção só na segunda?",
          a: "No painel, abra Promoções e crie uma promoção do dia. Envie a arte que você já tem ou escreva uma frase, como “toda segunda, leve 3 e pague 2”, e o app preenche os dias, os itens e o desconto. Você confere e publica. Se preferir, preencha tudo à mão. No dia ela aparece na sua loja e o desconto entra sozinho na sacola. Ela não soma com cupom nem com o prêmio do cartão fidelidade: entre a promoção e o cupom, vale o desconto maior.",
          link: { href: "/painel/promocoes", label: "Abrir Promoções" },
        },
        {
          q: "Que promoções consigo fazer?",
          a: "Desconto: R$ 5 OFF ou 10% OFF, com desconto máximo se quiser. Leve e pague: leve 3 e pague 2. Preço especial: 2 por R$ 70. Compre e leve: na compra de um hambúrguer, leve um suco por R$ 2,99, ganhe um brinde ou leve o 2º item com 50% OFF. Mais por menos: quanto mais o cliente leva ou gasta, maior o desconto. E entrega grátis. Em todas você escolhe os dias, o horário e o que participa, e pode pedir valor mínimo. Também dá para valer só no Pix, no cartão ou no dinheiro, e só na retirada ou só na entrega. O app aplica uma promoção por pedido: a que dá mais desconto.",
          link: { href: "/painel/promocoes/novo", label: "Criar promoção" },
        },
        {
          q: "Como sei que o pagamento mudou na entrega?",
          a: "Você recebe um aviso na hora, se as notificações estiverem ligadas, e o pedido mostra a forma de antes, quem mudou e a que horas. A troca não marca o pedido como pago nem muda o valor. Se mudou para Pix, veja no seu banco se caiu e confirme no pedido.",
        },
        {
          q: "Como respondo um pedido de orçamento?",
          a: "No painel, abra Pedidos › Orçamentos. Veja o que o cliente precisa e as fotos, informe o preço (ou uma faixa), o prazo e um recado, e envie. Quando o cliente aceitar, você recebe o aviso e combina o resto pelo WhatsApp. O botão “Pedir orçamento” não aparece em saúde e farmácia, em loja “sob consulta” nem em salão ou banho e tosa com tudo em preço fixo. Enquanto não chega nenhum pedido, essa tela diz se ele aparece na sua loja.",
          link: { href: "/painel/pedidos/orcamentos", label: "Abrir Orçamentos" },
        },
        {
          q: "Como peço avaliação para quem compra no balcão?",
          a: "No painel, abra Divulgar e imprima o QR code para avaliar a loja. Deixe no balcão ou na mesa: o cliente aponta a câmera e já cai na avaliação. Cada conta avalia uma vez pelo QR code.",
          link: { href: "/painel/divulgar#avaliacao", label: "Abrir Divulgar" },
        },
        {
          q: "Tenho uma garagem. Como anuncio meus carros e motos?",
          a: "No painel, abra Veículos e ligue a garagem. Depois toque em Novo veículo: até 20 fotos, ano, quilometragem, preço, formas de pagamento e se aceita troca. O cliente chama no WhatsApp para negociar, e você marca Reservado ou Vendido com um toque.",
          link: { href: "/painel/veiculos", label: "Abrir Veículos" },
        },
      ],
    },
    {
      id: "pacientes",
      title: "Para quem atende pacientes",
      items: [
        {
          q: "Como cadastro um paciente?",
          a: "No painel de nutricionista, abra Pacientes e toque em “Novo paciente”. Nome e WhatsApp já bastam. Quem marca horário pelo app pode ganhar a ficha sozinho. Na primeira vez, a tela pede seu nome, a região e o número do CRN, e você toca em “Começar”. Na ficha ficam “Avaliar”, “Plano” e “Relatório”.",
          link: { href: "/painel/pacientes", label: "Abrir Pacientes" },
        },
        {
          q: "O paciente pode preencher os dados dele?",
          a: "Pode. Abra a ficha e toque em “Pedir para preencher”. O botão aparece enquanto faltam dados. O WhatsApp abre com a mensagem pronta e você envia. O link vale 7 dias e uma resposta só. O que ele responde completa o que está vazio, sem trocar o que você já anotou. Confira e toque em “Ok, vi”. Quem marcou pelo app também pode tocar em “Adiante seu atendimento” no pedido.",
          link: { href: "/painel/pacientes", label: "Abrir Pacientes" },
        },
        {
          q: "Como chamo de volta quem precisa de retorno?",
          a: "Ao salvar a avaliação, responda “Voltar em quantos dias?”. Quando chega a hora, a pessoa aparece em Pacientes, na aba “Para voltar”. Toque no botão de chamar e passe uma por uma: “Chamar no WhatsApp” abre a mensagem pronta, e só você envia. Dá também para marcar o horário sugerido, tocar em “Pular” ou em “Não vai voltar”. Quem foi chamado sai da fila por 7 dias.",
          link: { href: "/painel/pacientes?filtro=voltar", label: "Ver quem é para voltar" },
        },
        {
          q: "Como faço acompanhamento por mês?",
          a: "Para vender: em Serviços, crie o serviço e escolha “Por mês” em “Como você cobra?”. Ponha o preço de 1, 3, 6 ou 12 meses. O preço é do período todo, e nada é cobrado sozinho depois. Para acompanhar: na ficha, em “Acompanhamento”, toque na duração que a pessoa fechou. Depois use “Marcar as próximas”. Quando faltam 7 dias ou menos, ela aparece em “Para voltar”, e você renova se ela quiser.",
          link: { href: "/painel/produtos/novo", label: "Criar um serviço" },
        },
        {
          q: "Como envio o relatório ao paciente?",
          a: "Na ficha, toque em “Relatório”. Precisa ter o CRN e uma avaliação. Leia o “Recado para o paciente”, ligue “Juntar o plano alimentar” se quiser e toque em “Gerar link”. Depois, “Enviar no WhatsApp” ou “Copiar link”. O link vale 7 dias, e um novo cancela o anterior. Com o nascimento na ficha, ele pede o dia e o mês antes de abrir. “Cancelar link” fecha o acesso, mas não apaga o PDF que a pessoa já salvou.",
          link: { href: "/painel/pacientes", label: "Abrir Pacientes" },
        },
        {
          q: "Como apago os dados de um paciente?",
          a: "Ficha vazia: abra e toque em “Apagar”, no fim da tela. Se já tem consulta, avaliação, plano, relatório, resposta ou acompanhamento, o app não apaga. Use “Arquivar” para tirar da lista: os dados continuam guardados. Se o paciente pediu para apagar, veja antes o que a sua profissão manda guardar e fale com o atendimento. Quando você exclui a conta, todas as fichas são apagadas: baixe antes em “Baixar todas as fichas”.",
          link: { href: "/privacidade#pacientes", label: "Ver a privacidade das fichas" },
        },
      ],
    },
    {
      id: "entrega",
      title: "Para quem entrega",
      items: [
        {
          q: "Como vejo onde estou no mapa da entrega?",
          a: `No Vitraa Entrega, toque em “Navegar” ou no botão de posição do mapa e permita a localização. Isso não mostra nada ao cliente, a não ser que você ligue isso também. Para traçar o caminho, a posição pode ir à Geoapify, o serviço que calcula a rota. O ${p} não guarda o trajeto.`,
        },
        {
          q: "Como mostro ao cliente onde estou?",
          a: "É opcional. Na primeira vez que você navega, ligue “Mostrar também ao cliente”. Nas próximas entregas, liga sozinho quando você sai para entregar, só com o app aberto. A loja também vê. Para parar, toque em “Desligar” na faixa do topo: vale também para as próximas.",
        },
        {
          q: "Como ouço as instruções do caminho?",
          a: "Com a entrega em andamento, toque no alto-falante do mapa. A voz começa desligada, e o botão só aparece se o celular tiver voz em português. Se preferir, toque em “Abrir rota no Maps” ou abra no Waze: eles recebem o endereço e falam o caminho.",
        },
        {
          q: "O cliente quer pagar de outro jeito. O que faço?",
          a: "Com o pedido a caminho, toque em “Cliente vai pagar de outro jeito” e escolha a forma nova. Aparecem só as que a loja aceita. No dinheiro, o app mostra o troco. No cartão, só se você estiver com a maquininha da loja. No Pix, a loja confirma se caiu: na dúvida, fale com ela antes de entregar.",
        },
        {
          q: "Por que o mapa não mostra o caminho?",
          a: "Pode faltar internet, o endereço não ter sido achado ou a rota não estar disponível na hora. A entrega funciona igual: use “Abrir rota no Maps” e, se o endereço estiver incompleto, confirme com o cliente.",
        },
      ],
    },
    ...(courierNetwork ? [courierHelp(p)] : []),
  ];
}

/** Rede de motoboys: primeiro o lado de quem entrega, depois o da loja */
const courierHelp = (p: string): HelpSection => ({
  id: "motoboys",
  title: "Rede de motoboys",
  items: [
    {
      q: "O que é a rede de motoboys?",
      a: `Um lugar para loja e motoboy se acharem para trabalhos por dia. O ${p} só aproxima os dois: não emprega, não define preço e não recebe nem repassa dinheiro. O uso é gratuito.`,
    },
    {
      q: "Sou motoboy. O que preciso para entrar?",
      a: `Ter 21 anos ou mais e CNH categoria A há pelo menos 2 anos, com EAR. Você faz o cadastro pelo celular. A resposta costuma sair em poucos minutos ou, se precisar de uma pessoa, ${ANSWER_BY}. Curso de motofrete, placa vermelha e vistoria não impedem: a loja vê a sua situação antes de contratar.`,
      link: { href: "/motoboys", label: "Ver a rede de motoboys" },
    },
    {
      q: "O que acontece com a minha CNH e a minha selfie?",
      a: `Só servem para conferir o cadastro. ${DOCS_DELETE_TEXT} A loja nunca recebe esses arquivos. O ${p} nunca pede senha do gov.br, foto de cartão, reconhecimento facial por link nem pagamento. Se alguém pedir, não mande e avise a gente.`,
      link: { href: "/privacidade#motoboys", label: "Ver na política de privacidade" },
    },
    {
      q: "Quem confere o cadastro do motoboy?",
      a: `${AI_CHECK_TEXT} O pedido fica na tela do seu cadastro, no botão “Quero que uma pessoa confira”. O sistema nunca recusa ninguém: isso só uma pessoa faz.`,
    },
    {
      q: "A conferência pediu outro arquivo. O que faço?",
      a: "Mande cada arquivo na tela do seu cadastro. Se só faltavam arquivos, ele volta sozinho para a conferência. Se faltava um dado, corrija e envie de novo. Com menos de 21 anos ou de 2 anos de categoria A, ainda não dá: mande de novo quando completar, e uma pessoa confere. Não concorda? Peça uma pessoa.",
    },
    {
      q: "Como o motoboy recebe?",
      a: `A loja paga direto a ele, por Pix ou dinheiro, no prazo do contrato. No fim do dia a loja manda o acerto com a conta, e o motoboy confere pelo app. O dinheiro nunca passa pelo ${p}.`,
    },
    {
      q: "E se houver acidente, dano ou falta de pagamento?",
      a: `O combinado, pagamento, impostos, INSS, seguro e papéis são entre a loja e o motoboy. O ${p} não responde por acidente, multa, dano à moto, ao pedido ou a outras pessoas, nem por falta de pagamento entre eles. Ele responde pelo que ele mesmo fizer, e isso não tira direitos de ninguém.`,
    },
    {
      q: "O que é o Vitraa Entrega?",
      a: "É o app de quem entrega, tanto o motoboy da rede quanto o entregador fixo da loja. Mostra as entregas com a rota no mapa, os ganhos e gastos e os trabalhos combinados.",
      link: { href: "/motoboy", label: "Abrir o Vitraa Entrega" },
    },
    {
      q: "Tenho loja. Como chamo um motoboy?",
      a: `Quando a rede abrir na sua cidade, o dono da loja encontra Motoboys no painel e pede entrada. Loja no ar, com documento e e-mail confirmados e sem pendência, entra na hora. Aí é só publicar uma vaga ou convidar alguém. Os dois aceitam o mesmo contrato pelo app.`,
      link: { href: "/painel/motoboys", label: "Abrir Motoboys no painel" },
    },
    {
      q: "O que quer dizer “Documentos conferidos”?",
      a: `${SEAL_TEXT} ${PERSON_TEXT} Isso não garante como o motoboy vai trabalhar. ${DOOR_TEXT} As entregas só aparecem para ele depois disso.`,
    },
    {
      q: "Dá para desmarcar um dia combinado?",
      a: "Dá. Com 24 horas ou mais, ou até 15 minutos depois de fechar se o motoboy ainda não chegou, ninguém paga nada. Fora disso, avise o quanto antes e veja no contrato o que vocês combinaram.",
    },
  ],
});

/** Dados estruturados FAQPage (Google) com as mesmas perguntas da página */
export function helpFaqJsonLd(sections: HelpSection[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: sections.flatMap((s) =>
      s.items.map((i) => ({ "@type": "Question", name: i.q, acceptedAnswer: { "@type": "Answer", text: i.a } })),
    ),
  };
}
