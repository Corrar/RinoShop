import type { MonthWays } from "@/lib/trade-fill";

/* ==========================================================================
   Os assuntos do painel: as dúvidas que lojista e prestador têm de verdade,
   com a resposta e a tela que resolve. A IA responde só com o que está aqui e
   as regras locais escolhem pelas palavras (doubt.ts).
   Cada resposta foi escrita olhando a tela: os nomes entre “ ” são os dos
   botões (um teste confere que existem no app). O que o app não faz é dito,
   com a saída que existe. Sem servidor: serve no navegador.
   ========================================================================== */

export type GuideTopic = {
  id: string;
  question: string;
  /** como as pessoas pedem, sem acento. Uma palavra ou várias: com várias, todas precisam aparecer */
  words: string[];
  answer: string;
  href: string;
  label: string;
  /** só serve para este tipo de loja */
  needs?: "service" | "vehicles" | "food" | "fashion" | "clients";
};

export const GUIDE_TOPICS: readonly GuideTopic[] = [
  /* ------------------------------ itens ------------------------------ */
  {
    id: "cadastrar-item",
    question: "Como cadastro um produto ou serviço?",
    words: ["cadastro", "cadastrar", "cadastrar produto", "cadastrar servico", "cadastrar item", "produto novo", "item novo", "servico novo", "novo produto", "adicionar produto", "colocar produto", "coloco produto", "coloco servico", "incluir produto", "primeiro produto"],
    answer: "Vá em Produtos e toque em “+ Novo”. Coloque foto e nome, escolha como você cobra e escreva o preço. No fim, toque em “Salvar”. Se preferir, conte aqui o que você vende ou faz, e eu monto a lista para você conferir.",
    href: "/painel/produtos/novo",
    label: "Cadastrar um item",
  },
  {
    id: "mudar-item",
    question: "Como mudo o preço ou o nome de um item?",
    words: ["mudar preco", "mudo preco", "alterar preco", "trocar preco", "aumentar preco", "atualizar preco", "preco errado", "editar", "edito", "alterar produto", "alterar item", "mudar nome", "corrigir", "corrigir preco", "editar produto", "editar produto cadastrei", "mudar peca", "alterar peca", "preco peca", "mudar valor", "aumentar valor", "trocar valor"],
    answer: "Vá em Produtos e toque no item. Mude o que precisar e toque em “Salvar”. A mudança vale para os próximos pedidos. Quem já pediu continua com o preço do dia do pedido.",
    href: "/painel/produtos",
    label: "Abrir Produtos",
  },
  {
    id: "apagar-item",
    question: "Como apago um item ou desfaço uma mudança?",
    words: ["apagar produto", "apago produto", "apaguei produto", "apagar item", "apaguei item", "excluir", "excluo", "excluir produto", "excluir item", "excluo produto", "apagar peca", "excluir peca", "tirar peca", "remover produto", "tirar produto", "deletar", "deletar produto", "desfazer", "desfaco", "desfazer mudanca", "voltar atras", "sem querer", "recuperar produto"],
    answer: "Abra o item em Produtos e toque em “Excluir”. Isso não dá para desfazer. Se for só por um tempo, deixe como “Esgotado” e o item continua guardado. O que mudou por aqui volta se você escrever “desfaz”. O botão “Desfazer” também aparece depois de ler um cardápio e de arrumar itens em Conferir itens.",
    href: "/painel/produtos",
    label: "Abrir Produtos",
  },
  {
    id: "conferir",
    question: "Como sei se cadastrei certo?",
    words: ["conferir", "confiro", "conferir itens", "conferir cadastro", "cadastrei certo", "cadastrei errado", "cadastro certo", "cadastro errado", "esta certo", "revisar cadastro", "revisar itens", "jeito certo de cobrar"],
    answer: "Abra Conferir itens. A tela mostra os itens que podem confundir o cliente, com o jeito de hoje e como fica depois. Toque em “Arrumar” no que fizer sentido. Se mudar de ideia, toque em “Desfazer” na mesma hora.",
    href: "/painel/produtos/conferir",
    label: "Conferir os itens",
  },
  {
    id: "foto-nao-vai",
    question: "Por que a foto não vai?",
    words: ["foto nao vai", "foto nao carrega", "foto nao sobe", "foto nao envia", "foto nao entra", "foto nao aparece", "nao consigo foto", "nao consigo enviar foto", "nao consigo colocar foto", "erro foto", "foto da erro", "foto trava", "carregar foto", "enviar foto", "mandar foto", "imagem nao carrega", "imagem nao vai", "foto produto nao aparece", "foto item nao aparece", "nao consigo colocar foto produto", "nao consigo enviar foto produto"],
    answer: "A foto precisa ser JPG, PNG ou WEBP, com até 25 MB. Foto HEIC, comum no iPhone, não entra: tire um print dela e envie o print. Depois de escolher, toque em “Usar assim” e espere terminar antes de salvar. Se ainda não for, confira a internet, saia da conta, entre de novo e tente.",
    href: "/painel/produtos",
    label: "Abrir Produtos",
  },
  {
    id: "foto-ajustar",
    question: "Como giro, corto ou escolho o tamanho da foto?",
    words: ["foto fica boa", "foto nao fica boa", "foto fica bonita", "foto feia", "girar foto", "giro foto", "virar foto", "foto deitada", "foto virada", "foto de lado", "foto torta", "foto cortada", "cortar foto", "recortar foto", "enquadrar", "tamanho foto", "tamanho imagem", "foto pequena", "foto grande", "foto embacada", "medida foto", "zoom foto", "colocar foto", "colocar foto produto", "trocar foto produto", "mudar foto produto"],
    answer: "Abra o item em Produtos e toque em “Colocar foto”. Não precisa acertar o tamanho: o app reduz sozinho. Na janela “Enquadrar a foto”, arraste, aproxime ou afaste e toque em “Usar assim”. Para girar não tem botão: gire antes na galeria do celular e envie de novo.",
    href: "/painel/produtos",
    label: "Abrir Produtos",
  },
  {
    id: "esgotado",
    question: "O item acabou. O que eu faço?",
    words: ["esgotado", "esgotou", "acabou", "acabou produto", "acabou item", "em falta", "faltou produto", "nao tenho mais", "sem estoque", "tirar de venda", "parar de vender", "desativar produto", "ocultar produto", "esconder produto"],
    answer: "Em Produtos, toque na chave “À venda” do item. Ele passa para “Esgotado” e o cliente não consegue pedir. Quando chegar de novo, toque outra vez. Se faltou só um sabor ou adicional, marque “Acabou” em Adicionais.",
    href: "/painel/produtos",
    label: "Abrir Produtos",
  },
  {
    id: "estoque",
    question: "Como controlo o estoque?",
    words: ["estoque", "controlar estoque", "controle de estoque", "quantos tenho", "baixar estoque", "repor", "quantidade em estoque", "limite de unidades"],
    answer: "Abra o item, toque em “Mais opções” e em “Estoque”. Escreva quantos você tem. Cada pedido diminui sozinho e, quando chega a zero, o item fica esgotado. Se deixar em branco, o app não controla a quantidade.",
    href: "/painel/produtos",
    label: "Abrir Produtos",
  },
  {
    id: "encomenda",
    question: "Como vendo por encomenda, com prazo?",
    words: ["encomenda", "por encomenda", "sob encomenda", "encomendar", "prazo", "antecedencia", "dias antes", "pedir antes", "prazo de producao", "fazer sob pedido"],
    answer: "No cadastro do item, em “Já tem pronto ou faz por encomenda?”, toque em “Por encomenda” e diga de quanto tempo precisa. O cliente vê o prazo antes de pedir, e ele começa a contar quando você aceita o pedido.",
    href: "/painel/produtos",
    label: "Abrir Produtos",
  },
  {
    id: "dias-do-item",
    question: "Como vendo um item só em certos dias ou horas?",
    words: ["so no sabado", "so no domingo", "so na sexta", "so no almoco", "so a noite", "so de manha", "so em alguns dias", "certos dias", "alguns dias", "alguns horarios", "item so dia", "prato do dia", "dia da semana", "vender so dia", "aparecer so"],
    answer: "Abra o item, toque em “Mais opções” e em “Dias e horário”. Ligue “Vender só em alguns dias ou horários” e escolha os dias e as horas. Fora deles, o cliente não consegue pedir esse item.",
    href: "/painel/produtos",
    label: "Abrir Produtos",
  },
  {
    id: "secoes",
    question: "Como organizo as seções e a ordem dos itens?",
    words: ["secao", "secoes", "organizar", "organizo", "organizar cardapio", "organizar produtos", "ordem dos produtos", "ordem dos itens", "mudar ordem", "separar por categoria", "categorias", "nova secao", "renomear secao", "item em primeiro"],
    answer: "Em Produtos, toque em “⋯” e em “Organizar”. Arraste as seções e os itens para a ordem que quiser. Toque no nome de uma seção para mudar, ou em “Nova seção” para criar outra. Dá para escolher ali os itens em destaque.",
    href: "/painel/produtos/organizar",
    label: "Organizar os itens",
  },
  {
    id: "cardapio-inteiro",
    question: "Dá para cadastrar o cardápio inteiro de uma vez?",
    words: ["ler cardapio", "foto do cardapio", "tirar foto cardapio cadastrar", "pdf", "pdf do cardapio", "cardapio inteiro", "cardapio pronto", "cadastrar tudo", "todos de uma vez", "muitos produtos", "lista pronta", "tabela de precos", "importar", "planilha", "excel", "importar produtos", "cardapio no papel", "foto cardapio papel"],
    answer: "Sim. Em Produtos, toque em “⋯” e em “Ler cardápio por foto” ou “Ler tabela por foto” e mande fotos ou o PDF. Você confere antes de salvar. Se a opção não aparecer, use “Importar planilha” e cole as linhas da sua planilha, com nome e preço.",
    href: "/painel/produtos",
    label: "Abrir Produtos",
  },
  {
    id: "trazer-pelo-link",
    question: "Já tenho tudo em outro site. Dá para trazer?",
    words: ["cardapio digital", "importar cardapio", "importar cardapio digital", "trazer cardapio", "trago cardapio", "trazer produtos", "trazer site", "trago site", "copiar site", "copiar cardapio", "importar site", "importar link", "trazer link", "trazer pelo link", "trazer pelo site", "link do cardapio", "link cardapio digital", "cardapio outro site", "cardapio outro aplicativo", "tenho cardapio online", "cardapio na internet", "cardapio online", "tenho site", "migrar"],
    answer: "Dá. Em Produtos, toque em “⋯” e em “Trazer pelo link”, cole o link da sua página e confira os itens antes de salvar. As fotos vêm junto, quando o site deixa. Se a página não abrir, mande prints ou cole o texto. Para fotos do que você já fez, use o mesmo botão em Trabalhos realizados.",
    href: "/painel/produtos/link",
    label: "Trazer pelo link",
  },
  /* ------------------------------ jeito de cobrar ------------------------------ */
  {
    id: "a-partir-de",
    question: "Como coloco preço “a partir de”?",
    words: ["a partir de", "partir de", "preco minimo", "valor minimo", "valor inicial", "preco varia", "preco muda conforme", "preco nao e fixo", "preco depende"],
    answer: "No cadastro do item, em “Como você cobra?”, escolha “A partir de” e escreva o menor valor. O cliente vê de onde o preço começa e faz o pedido. Depois você confirma o valor final com ele.",
    href: "/painel/produtos/novo",
    label: "Cadastrar um item",
  },
  {
    id: "sob-orcamento",
    question: "Como deixo um item sob orçamento, sem preço?",
    words: ["sob orcamento", "item sob orcamento", "colocar orcamento", "servico por orcamento", "sem preco", "nao mostrar preco", "nao quero mostrar preco", "esconder preco", "tirar preco", "cada um e diferente", "preco a combinar", "nao quero aparecer preco"],
    answer: "No cadastro do item, em “Como você cobra?”, escolha “Sob orçamento”. O cliente conta o que quer, manda fotos se precisar e espera sua resposta com o preço. Se quiser, mostre um valor de referência para ele ter uma ideia.",
    href: "/painel/produtos/novo",
    label: "Cadastrar um item",
  },
  {
    id: "por-medida",
    question: "Como cobro por kg, metro, litro, hora ou diária?",
    words: ["quilo", "kilo", "kg", "por quilo", "por peso", "gramas", "litro", "metro", "metro quadrado", "m2", "por hora", "cobrar hora", "cobro hora", "diaria", "por dia", "por medida", "pesar", "balanca"],
    answer: "Em “Como você cobra?”, escolha “Por kg ou medida” e depois a medida: kg, 100 g, litro, metro ou metro quadrado. Quem presta serviço também tem hora e diária. O cliente diz quanto quer e já vê o total. Se o peso só sai na hora, ligue “Fechar o valor depois de pesar”.",
    href: "/painel/produtos/novo",
    label: "Cadastrar um item",
  },
  {
    id: "por-quantidade",
    question: "Como vendo o cento, a dúzia ou um pacote?",
    words: ["cento", "meio cento", "por cento", "duzia", "por duzia", "por quantidade", "pacote", "pacote de", "kit com", "atacado", "vender em quantidade", "preco por quantidade", "caixa com"],
    answer: "Em “Como você cobra?”, escolha “Por quantidade”. Marque as quantidades que você vende, como meio cento e cento, e escreva o preço de cada uma. Se a sua não estiver na lista, toque em “Outra”.",
    href: "/painel/produtos/novo",
    label: "Cadastrar um item",
  },
  {
    id: "tamanhos",
    question: "Como coloco tamanhos com preço diferente?",
    words: ["tamanho", "tamanhos", "p m g", "p m e g", "pequeno medio grande", "tamanho da roupa", "tamanho com preco", "preco por tamanho", "preco cada tamanho", "numeracao", "grade de tamanhos"],
    answer: "No cadastro, com “Preço fixo”, responda “Sim, muda” na pergunta se o preço muda. Escreva cada tamanho com o preço dele. Se todos custam igual, crie um grupo com os tamanhos em Adicionais e deixe o cliente escolher um.",
    href: "/painel/produtos/novo",
    label: "Cadastrar um item",
  },
  {
    id: "sabores",
    question: "Como coloco os sabores?",
    words: ["sabor", "sabores", "recheio", "recheios", "cada sabor preco", "sabor com preco", "preco por sabor", "escolher sabor", "varios sabores", "cores", "modelos"],
    answer: "Se cada sabor tem um preço, responda “Sim, muda” no cadastro do item e escreva o preço de cada um. Se todos custam igual, crie um grupo chamado Sabor em Adicionais e diga em quais itens ele vale. O cliente escolhe antes de pedir.",
    href: "/painel/produtos/adicionais",
    label: "Abrir Adicionais",
  },
  {
    id: "meio-a-meio",
    question: "Como faço pizza meio a meio?",
    words: ["meio a meio", "meia a meia", "metade metade", "dois sabores", "2 sabores", "pizza dois sabores", "pizza metade", "misturar sabores", "tres sabores", "2 recheios", "dois recheios", "escolher 2 recheios", "escolher dois recheios", "escolher 2 sabores", "sabor cobra mais caro"],
    answer: "Com sabores do mesmo preço, crie em Adicionais o grupo Sabor com “Escolhe vários”. Toque em “Até um número” e deixe no mínimo 1 e no máximo 2. Se cada sabor tem um preço, o app ainda não calcula o maior valor sozinho. Nesse caso, cadastre um item Pizza meio a meio com o preço que você cobra.",
    href: "/painel/produtos/adicionais",
    label: "Abrir Adicionais",
    needs: "food",
  },
  {
    id: "adicionais",
    question: "Como coloco adicionais ou uma escolha obrigatória?",
    words: ["adicional", "adicionais", "acrescimo", "extra", "extras", "borda", "borda recheada", "complemento", "complementos", "acompanhamento", "opcional", "obrigatorio", "obrigatoria", "escolha obrigatoria", "ponto da carne", "cobertura", "bacon", "opcao", "opcoes", "molho"],
    answer: "Abra Adicionais e toque em “Novo grupo”, ou comece por “Modelos prontos”. Escreva as opções e o valor de cada uma. Escolha “Escolhe 1, obrigatório” quando o cliente precisa responder. Depois marque em quais itens o grupo vale.",
    href: "/painel/produtos/adicionais",
    label: "Abrir Adicionais",
  },
  {
    id: "combo",
    question: "Como monto um combo?",
    words: ["combo", "combos", "montar combo", "kit de produtos", "juntar produtos", "varios produtos juntos", "lanche com bebida", "cesta pronta"],
    answer: "Crie um item novo com “Preço fixo”. Em “Mais opções”, ligue “Este produto é um combo” e escolha pelo menos dois itens da sua loja. Escreva um preço só para tudo. Combo não funciona com item por encomenda.",
    href: "/painel/produtos/novo",
    label: "Cadastrar um combo",
  },
  {
    id: "monta-cada-um",
    question: "Como faço um combo em que o cliente monta cada um?",
    words: ["montar cada um", "monta cada um", "monta cada", "montar cada", "escolhe cada um", "escolher cada um", "sabor cada um", "sabor cada pizza combo", "combo cada um", "adicionais cada um", "adicionais segundo", "complementos segundo", "montar segundo", "monta segundo", "so monta um", "so montar um", "so escolhe um", "so monta combo", "combo escolher uma vez", "combo escolhe uma vez", "combo adicionais uma vez", "combo 2", "combo 3", "combo 4", "combo dois", "combo duas", "combo tres", "kit 2 sabores", "kit 3 sabores", "kit dois sabores", "kit tres sabores", "kit sabores diferentes", "combo sabores diferentes", "vem mais de um"],
    answer: "1. Abra o combo em Produtos, ou crie um com “Preço fixo” e o preço do conjunto.\n2. Em “Opções e adicionais”, coloque o que o cliente escolhe em um só.\n3. Ligue “Vem mais de um?” e diga em “Quantos vêm”. O cliente monta o primeiro, depois o segundo, e o pedido chega separado.",
    href: "/painel/produtos",
    label: "Abrir Produtos",
  },
  /* ------------------------------ roupas e calçados ------------------------------ */
  {
    id: "roupa-rapido",
    question: "Como cadastro roupa rápido?",
    words: ["cadastro roupa", "cadastrar roupa", "roupa rapido", "roupa nova", "mercadoria nova", "chegou mercadoria", "chegou roupa", "cadastrar peca", "varias pecas", "varias fotos", "colocar varias fotos", "muitas fotos", "novas pecas", "juntar fotos", "fotos mesma peca", "foto da etiqueta", "preco da etiqueta"],
    answer: "Toque em “Novas peças” e escolha várias fotos de uma vez. Frente e costas da mesma peça se juntam numa só, e o preço entra sozinho quando dá para ler na etiqueta. Em “Igual para todas”, diga o que se repete, como os tamanhos. Depois confira o nome, o preço e a quantidade de cada peça e publique.",
    href: "/painel/produtos/pecas",
    label: "Cadastrar novas peças",
    needs: "fashion",
  },
  {
    id: "roupa-dobrada",
    question: "Tenho muita roupa dobrada. Preciso cadastrar tudo?",
    words: ["roupa dobrada", "peca dobrada", "muita roupa", "muita peca", "peca parecida", "pecas iguais", "roupa prateleira", "foto de todas", "cadastrar todas"],
    answer: "Não precisa. Novidade: uma foto para cada peça, porque é o que mais chama. Roupa dobrada, como camiseta e jeans: um cadastro por modelo, com a quantidade de cada tamanho. O resto pode ficar sem cadastro: em Minha loja, ligue “Produtos sob consulta” e o cliente pergunta pela peça que procura.",
    href: "/painel/produtos/pecas",
    label: "Cadastrar novas peças",
    needs: "fashion",
  },
  {
    id: "vendi-na-loja",
    question: "Vendi na loja. Como tiro do app?",
    words: ["vendi loja", "vendi balcao", "vendi peca", "vendi roupa", "venda balcao", "dar baixa", "dou baixa", "baixa peca", "tirar app", "tiro app", "tirar estoque", "escrever na busca", "escrever venda"],
    answer: "Em Produtos, toque em “Vendi” na peça e escolha o tamanho que saiu. O app tira uma unidade na hora. Se errar, toque em “Desfazer”. Quem é da equipe também pode fazer isso. Você também pode escrever na busca de Produtos, do jeito que fala: vendi a blusa preta M. Confira e toque em “Confirmar”. O que vende pelo app sai sozinho.",
    href: "/painel/produtos",
    label: "Abrir Produtos",
    needs: "fashion",
  },
  {
    id: "acabou-tamanho",
    question: "Acabou um tamanho. O que eu faço?",
    words: ["acabou", "acabou tamanho", "acabou peca", "acabou roupa", "esgotado", "esgotou", "em falta", "faltou tamanho", "nao tenho mais", "sem estoque", "tirar de venda", "parar de vender", "repor", "chegou tamanho"],
    answer: "Se vendeu na loja, toque em “Vendi” na peça e escolha o tamanho. Se vendeu pelo app, ele já saiu sozinho. O tamanho que acabou aparece riscado e o cliente não consegue pedir. Quando acaba tudo, a peça sai da loja. Chegou mais? Toque em “Repor”, ou escreva na busca de Produtos: chegou 3 M do vestido floral.",
    href: "/painel/produtos",
    label: "Abrir Produtos",
    needs: "fashion",
  },
  {
    id: "peca-unica",
    question: "Como cadastro uma peça única?",
    words: ["peca unica", "cadastrar peca unica", "unidade unica", "so tenho uma", "uma de cada", "roupa unica"],
    answer: "Cadastre com o tamanho dela e quantidade 1. O cliente vê que é a última unidade e, quando alguém pede, ela sai da loja sozinha. Se vender no balcão, toque em “Vendi” na mesma hora, para ninguém pedir uma peça que já foi.",
    href: "/painel/produtos/pecas",
    label: "Cadastrar novas peças",
    needs: "fashion",
  },
  {
    id: "conjunto",
    question: "Como cadastro um conjunto?",
    words: ["conjunto", "cadastrar conjunto", "roupa conjunto", "duas pecas juntas", "blusa com calca"],
    answer: "Cadastre o conjunto como uma peça só, com uma foto, um preço e a quantidade de cada tamanho. Se também vende separado, cadastre cada parte como outra peça. Ao vender uma parte no balcão, lembre de baixar também o conjunto. Peça com quantidade por tamanho não entra em combo.",
    href: "/painel/produtos/pecas",
    label: "Cadastrar novas peças",
    needs: "fashion",
  },
  {
    id: "tamanho-e-cor",
    question: "Como coloco tamanho, cor e mais fotos na peça?",
    words: ["tamanho", "tamanhos", "tamanho cor", "cores", "cor da roupa", "cor da peca", "p m g", "p m e g", "tamanho roupa", "preco por tamanho", "numeracao", "grade de tamanhos", "estoque", "controlar estoque", "quantos tenho", "quantidade tamanho", "modelos", "mais fotos", "outra foto", "foto das costas", "foto de cada cor"],
    answer: "Em Produtos, toque na peça. Marque os tamanhos e as cores que você tem e escreva a quantidade de cada um. O cliente só consegue pedir o que tem, e cada pedido diminui sozinho. Se o preço muda com o tamanho, responda “Sim, muda” e escreva o valor de cada um. Ali também cabem mais fotos, como as costas e cada cor.",
    href: "/painel/produtos",
    label: "Abrir Produtos",
    needs: "fashion",
  },
  {
    id: "so-novidades",
    question: "Como mostro as novidades e baixo o preço das paradas?",
    words: ["novidade", "novidades", "so novidades", "mostrar novidades", "peca nova em primeiro", "pecas novas primeiro", "ultimas pecas", "peca parada", "roupa parada", "roupa encalhada", "peca encalhada", "baixar preco", "baixo preco", "baixar preco parada", "baixar preco sozinho", "desconto parada"],
    answer: "As peças novas ficam em Novidades, no topo da sua loja, por 14 dias. Para mostrar só elas, ligue “Produtos sob consulta” em Minha loja. Peça parada há 45 dias (60 em loja nova) aparece num aviso em Produtos: toque em “Baixar o preço”. Ali dá para ligar “Fazer isso sozinho toda semana”: começa uma semana depois, com 45 dias de vendas marcadas, e pula peça em promoção. Você recebe um aviso e pode desfazer.",
    href: "/painel/produtos",
    label: "Abrir Produtos",
    needs: "fashion",
  },
  /* ------------------------------ promoções ------------------------------ */
  {
    id: "promocao",
    question: "Como faço uma promoção?",
    words: ["promocao", "promocoes", "promocao do dia", "fazer promocao", "desconto", "colocar desconto", "desconto dia", "oferta", "liquidacao", "baixar preco por um dia", "preco promocional", "dar desconto", "dar desconto dia", "frete gratis", "entrega gratis", "frete gratis acima", "entrega gratis acima"],
    answer: "Em Promoção do dia, toque em “Criar promoção”. Escreva a promoção com suas palavras ou mande a arte dela, confira os dias e o horário e toque de novo em “Criar promoção”. Serve também para entrega grátis a partir de um valor. O desconto entra sozinho no pedido. Para baixar o preço de um item só, use “Preço em promoção” no cadastro dele.",
    href: "/painel/promocoes",
    label: "Criar uma promoção",
  },
  {
    id: "compre-e-leve",
    question: "Como faço leve 3 e pague 2, ou compre e leve outro?",
    words: ["leve pague", "leve 3 pague 2", "leve 2 pague 1", "compre e leve", "compre leve", "compre ganhe", "comprar ganha", "brinde", "segundo item", "promocao com outro produto"],
    answer: "Em Promoção do dia, crie uma promoção e escolha “Leve e pague” ou “Compre e leve”. Diga quais itens entram e em que dias vale. O app confere a sacola do cliente e aplica sozinho.",
    href: "/painel/promocoes",
    label: "Criar uma promoção",
  },
  {
    id: "cupom",
    question: "Como crio um cupom de desconto?",
    words: ["cupom", "cupons", "cupom de desconto", "codigo de desconto", "cupom primeira compra", "cupom entrega gratis", "cupom frete gratis", "indique um amigo", "indicacao"],
    answer: "Em Cupons, toque em “Novo cupom”. Pode ser porcentagem, valor em reais, entrega grátis ou brinde. Escolha a validade, o pedido mínimo e quantas vezes pode usar. Também dá para valer só no primeiro pedido. Cupom não soma com a Promoção do dia.",
    href: "/painel/cupons",
    label: "Abrir Cupons",
  },
  {
    id: "fidelidade",
    question: "Como funciona o cartão fidelidade?",
    words: ["fidelidade", "cartao fidelidade", "cartao de fidelidade", "selo", "selos", "juntar pontos", "pontos", "premiar cliente", "cliente fiel", "carimbo"],
    answer: "Em Cartão fidelidade, escolha quantos selos o cliente junta e o que ele ganha, e ligue o cartão. Quem pede pelo app com conta ganha o selo sozinho quando você conclui o pedido. O cartaz para o balcão fica em Divulgar.",
    href: "/painel/fidelidade",
    label: "Abrir o cartão fidelidade",
  },
  /* ------------------------------ trabalhos e orçamentos ------------------------------ */
  {
    id: "trabalhos",
    question: "Como mostro meus trabalhos, com antes e depois?",
    words: ["meus trabalhos", "mostrar trabalhos", "mostro trabalhos", "trabalhos realizados", "trabalhos prontos", "fotos dos trabalhos", "trabalhos que fiz", "servicos feitos", "antes e depois", "antes depois", "galeria", "mostrar servico"],
    answer: "Em Trabalhos realizados (em loja de produto, o nome é Galeria), toque em “Novo trabalho”. Escolha “Galeria”, com até 10 fotos, ou “Antes e depois”, com duas fotos. Dê um título e salve. Loja de saúde usa só a galeria.",
    href: "/painel/trabalhos",
    label: "Mostrar um trabalho",
  },
  {
    id: "pedidos-de-orcamento",
    question: "Como recebo e respondo pedidos de orçamento?",
    words: ["responder orcamento", "respondo orcamento", "pedido de orcamento", "pedir orcamento", "cliente orcamento", "receber orcamento", "recebo orcamento", "mandar orcamento", "enviar orcamento", "ver orcamentos", "recusar orcamento"],
    answer: "O pedido chega em Pedidos, na parte de orçamentos. Escreva o preço, o prazo e um recado, e toque em “Enviar resposta”. O cliente é avisado. O botão “Pedir orçamento” aparece para quem presta serviço. Quem vende produto pode ter itens com “Sob orçamento”.",
    href: "/painel/pedidos/orcamentos",
    label: "Ver orçamentos",
  },
  /* ------------------------------ pacientes ------------------------------ */
  {
    id: "paciente-novo",
    question: "Como cadastro um paciente?",
    words: ["cadastrar paciente", "paciente novo", "adicionar paciente", "colocar paciente", "ver pacientes", "ficam pacientes", "lista de pacientes", "ficha", "prontuario", "anamnese", "anotar peso", "anotar exame", "anotar paciente", "avaliar paciente", "avaliacao paciente", "fazer avaliacao", "plano alimentar", "montar dieta"],
    answer: "Abra Pacientes e toque em “Novo paciente”. Nome e WhatsApp já bastam. Quem marca horário pelo app pode ganhar a ficha sozinho. Na ficha ficam “Avaliar”, “Plano” e “Relatório”. Peso, exame e observação ficam só lá, e não aqui no Assistente.",
    href: "/painel/pacientes",
    label: "Abrir Pacientes",
    needs: "clients",
  },
  {
    id: "paciente-preencher",
    question: "Como peço para o paciente preencher os dados?",
    words: ["paciente preencher", "paciente preenche", "pedir para preencher", "preencher dados", "preencher ficha", "preencher formulario", "formulario", "questionario", "link do paciente", "paciente responder"],
    answer: "Abra a ficha e toque em “Pedir para preencher”. O WhatsApp abre com a mensagem pronta, e você envia. O link vale 7 dias e uma resposta só. O que ele responde completa o que está vazio, sem trocar o que você anotou. Confira e toque em “Ok, vi”.",
    href: "/painel/pacientes",
    label: "Abrir Pacientes",
    needs: "clients",
  },
  {
    id: "paciente-relatorio",
    question: "Como envio o relatório ao paciente?",
    words: ["relatorio paciente", "ver relatorio", "enviar relatorio", "mandar relatorio", "gerar relatorio", "relatorio de avaliacao", "relatorio evolucao", "pdf paciente", "evolucao do paciente", "enviar plano alimentar", "mandar plano alimentar", "enviar avaliacao"],
    answer: "Na ficha, toque em “Relatório”. Precisa ter o CRN e uma avaliação. Leia o “Recado para o paciente” e toque em “Gerar link”. Depois, “Enviar no WhatsApp” ou “Copiar link”. O link vale 7 dias, e um novo cancela o anterior.",
    href: "/painel/pacientes",
    label: "Abrir Pacientes",
    needs: "clients",
  },
  {
    id: "paciente-volta",
    question: "Como chamo de volta quem precisa de retorno?",
    words: ["retorno", "retornos", "retorno paciente", "fila de retorno", "para voltar", "chamar de volta", "chamar paciente", "paciente voltar", "paciente sumiu", "paciente nao voltou", "quem precisa voltar", "voltar em quantos dias"],
    answer: "Ao salvar a avaliação, responda “Voltar em quantos dias?”. Quando chega a hora, a pessoa aparece em Pacientes, na aba “Para voltar”. “Chamar no WhatsApp” abre a mensagem pronta, e só você envia. Quem foi chamado sai da fila por 7 dias.",
    href: "/painel/pacientes?filtro=voltar",
    label: "Ver quem é para voltar",
    needs: "clients",
  },
  {
    id: "paciente-proximas",
    question: "Como marco as próximas consultas do acompanhamento?",
    words: ["marcar proximas", "proximas consultas", "proxima consulta", "marcar as proximas", "marcar varias consultas", "consultas do mes", "consultas do acompanhamento", "marcar acompanhamento", "renovar acompanhamento", "acompanhamento paciente"],
    answer: "Na ficha, em “Acompanhamento”, toque na duração que a pessoa fechou. Depois toque em “Marcar as próximas” e confira os dias. Quando faltam 7 dias ou menos, ela aparece em “Para voltar”, e você renova se ela quiser.",
    href: "/painel/pacientes",
    label: "Abrir Pacientes",
    needs: "clients",
  },

  /* ------------------------------ serviço, agenda e curso ------------------------------ */
  {
    id: "agenda",
    question: "Como funciona a agenda e como coloco profissionais?",
    words: ["agenda", "agendamento", "agendar", "hora marcada", "horario marcado", "marcar horario", "profissional", "profissionais", "outro profissional", "confirmar sozinho", "cliente marcar", "paciente marcar", "remarcar", "compromisso"],
    answer: "Em Minha loja, abra Agenda e serviço. Escolha “Horário marcado” e coloque quem atende em “Adicionar profissional”, se tiver mais gente. A agenda usa o seu horário de funcionamento e o tempo de cada serviço. O cliente só vê hora livre.",
    href: "/painel/loja?secao=servico",
    label: "Arrumar a agenda",
    needs: "service",
  },
  {
    id: "folga",
    question: "Como marco folga ou férias na agenda?",
    words: ["folga", "folgas", "ferias", "tirar folga", "bloquear horario", "bloquear dia", "fechar agenda", "fecho agenda", "fechar o dia", "nao vou atender", "dia de folga", "marcar folga", "folga amanha"],
    answer: "Na Agenda, abra o dia e toque em “Fechar o dia”. Para viagem ou descanso maior, use “Férias ou vários dias”. Para tirar só uma hora, use “Bloquear”. Quem já marcou continua marcado: combine com a pessoa.",
    href: "/painel/agenda",
    label: "Abrir a agenda",
    needs: "service",
  },
  {
    id: "por-mes",
    question: "Como vendo acompanhamento por mês?",
    words: ["vender acompanhamento", "cobrar acompanhamento", "acompanhamento mes", "acompanhamento meses", "acompanhamento mensal", "por mes", "cobrar por mes", "vender por mes", "plano mensal", "plano do mes", "pacote mensal", "pacote de meses", "varios meses", "trimestral", "semestral"],
    answer: "No cadastro do item, em “Como você cobra?”, escolha “Por mês”. Escreva o preço de 1, 3, 6 ou 12 meses, só das durações que você quiser. O preço é do período todo, e nada é cobrado sozinho depois. Se preferir, conte aqui: acompanhamento 3 meses 600.",
    href: "/painel/produtos/novo",
    label: "Cadastrar um item",
    needs: "service",
  },
  {
    id: "curso",
    question: "Como cadastro um curso com mensalidade?",
    words: ["curso", "cursos", "mensalidade", "aula", "aulas", "aula por mes", "cobrar aula por mes", "curso por mes", "turma", "turmas", "aula experimental", "aluno", "material do curso"],
    answer: "No cadastro do item, em “Como você cobra?”, escolha “Por mês (curso)”. Escreva o valor do mês e, se tiver, matrícula e material. Diga se é em turmas ou individual. O app mostra os valores e recebe a matrícula, mas não cobra a mensalidade: isso é entre você e o aluno.",
    href: "/painel/produtos/novo",
    label: "Cadastrar um curso",
    needs: "service",
  },
  {
    id: "matricula",
    question: "Onde vejo e confirmo as matrículas?",
    words: ["matricula", "matriculas", "ver matriculas", "confirmar matricula", "aluno novo", "lista de espera", "vaga na turma", "recusar matricula"],
    answer: "Em Pedidos, abra a parte de matrículas. Toque em “Confirmar matrícula” para aceitar o aluno. Quem ficou na espera porque a turma encheu tem o botão “Chamar da espera”. O aluno é avisado do que você decidir.",
    href: "/painel/pedidos/matriculas",
    label: "Ver matrículas",
    needs: "service",
  },
  {
    id: "ligar-servico",
    question: "Presto serviço. Como ligo a agenda?",
    words: ["presto servico", "prestar servico", "prestador de servico", "minha loja presta", "ligar agenda", "ativar agenda", "uso agenda", "usar agenda", "nao tenho agenda", "cade agenda", "trabalho com servico", "atendo em casa"],
    answer: "Em Minha loja, abra O que você vende e ligue “Minha loja presta serviços”. Aí aparece a Agenda, e o cliente também pode pedir orçamento.",
    href: "/painel/loja?secao=tipo",
    label: "Ligar o atendimento",
  },
  {
    id: "veiculos",
    question: "Como anuncio um carro ou uma moto?",
    words: ["veiculo", "veiculos", "carro", "carros", "moto", "motos", "caminhao", "vender carro", "carro vender", "vender moto", "anunciar carro", "garagem", "carro vendido", "aceito troca"],
    answer: "Em Veículos, toque em “Novo veículo”. Coloque as fotos, o ano, a quilometragem, o preço e se aceita troca. Quando fechar negócio, marque como vendido. O cliente chama você para negociar.",
    href: "/painel/veiculos",
    label: "Abrir Veículos",
    needs: "vehicles",
  },
  {
    id: "ligar-garagem",
    question: "Vendo carros ou motos. Como ligo os veículos?",
    words: ["ligar garagem", "ligar a garagem", "ligar veiculos", "ativar veiculos", "vendo carros", "vendo motos", "vender carro onde", "quero vender carro", "revenda"],
    answer: "Em Minha loja, abra O que você vende e ligue “Vendo carros, motos ou caminhões”. Aí aparece a parte de Veículos no seu painel, com fotos, ficha e preço de cada um.",
    href: "/painel/loja?secao=tipo",
    label: "Ligar os veículos",
  },
  /* ------------------------------ a loja ------------------------------ */
  {
    id: "horario",
    question: "Como mudo o horário de funcionamento?",
    words: ["horario", "horarios", "horario de funcionamento", "mudar horario", "mudo horario", "hora de abrir", "abrir mais cedo", "loja fechada", "aparece fechada", "fechada", "fora do horario", "pedindo fora do horario", "abrir domingo", "fechar domingo", "hora de fechar", "abro fecho", "feriado", "depois da meia noite", "madrugada", "intervalo de almoco"],
    answer: "Em Minha loja, abra Horário de funcionamento. Marque os dias que abre e as horas. Para fechar no almoço, use “Outro horário”. Se passa da meia-noite, escreva assim mesmo, como 18:00 até 00:30. Fora desse horário, a loja aparece fechada.",
    href: "/painel/loja?secao=horarios",
    label: "Arrumar os horários",
  },
  {
    id: "pausar",
    question: "Como paro de receber pedidos por um tempo?",
    words: ["pausar", "pauso", "pausar loja", "pausar pedidos", "parar pedidos", "parar de receber", "fechar loja hoje", "fecho loja hoje", "fechar mais cedo", "fecho mais cedo", "muito movimento", "loja pausada", "retomar", "tirar loja do ar", "parar uns dias"],
    answer: "Em Pedidos, toque em “Pausar” e escolha 30 minutos, 1 hora, 2 horas ou “Até eu retomar”. O cliente vê que a loja está em pausa e não consegue pedir. Para voltar antes, toque em “Retomar”.",
    href: "/painel/pedidos",
    label: "Abrir Pedidos",
  },
  {
    id: "entrega",
    question: "Como coloco a taxa de entrega por bairro?",
    words: ["entrega", "entregar", "taxa", "taxa de entrega", "taxa por bairro", "bairro", "bairros", "frete", "valor da entrega", "onde entrego", "tempo de entrega", "motoboy", "nao entregar bairro", "taxa mais longe", "cobrar mais longe", "longe", "taxa centro"],
    answer: "Em Minha loja, abra Endereço e entrega. Marque “Entrega” e escreva a “Taxa de entrega”. Para cobrar diferente em cada lugar, ligue “Cobrar taxa diferente por bairro”. Se só atende esses bairros, ligue “Só entrego nos bairros com taxa”. Quem presta serviço vê “Na casa do cliente” e “Taxa de deslocamento”.",
    href: "/painel/loja?secao=entrega",
    label: "Arrumar a entrega",
  },
  {
    id: "retirada",
    question: "Como deixo só retirada na loja?",
    words: ["retirada", "retirar", "so retirada", "retirar na loja", "retirada balcao", "buscar na loja", "cliente busca", "nao entrego", "nao faco entrega", "sem entrega", "nao tem entrega", "hoje nao tem entrega"],
    answer: "Em Minha loja, abra Endereço e entrega. Deixe “Retirada” marcada e desmarque “Entrega”. Se for só por hoje, marque de novo depois. Confira se o endereço está certo, porque é ele que o cliente vê para buscar. Quem presta serviço vê “No meu endereço” e “Na casa do cliente”.",
    href: "/painel/loja?secao=entrega",
    label: "Arrumar a retirada",
  },
  {
    id: "pix",
    question: "Como recebo por Pix, cartão ou dinheiro?",
    words: ["pix", "chave pix", "pagamento", "forma de pagamento", "formas de pagamento", "cartao", "cartao de credito", "aceita cartao", "maquininha", "dinheiro", "receber pagamento", "receber dinheiro", "como recebo", "comprovante"],
    answer: "Em Minha loja, abra Formas de pagamento. Marque o que você aceita e coloque a sua chave Pix. O cliente paga direto para você, no Pix, na entrega ou na retirada. O app não cobra cartão pela internet e não segura o seu dinheiro.",
    href: "/painel/loja?secao=pagamento",
    label: "Arrumar o pagamento",
  },
  {
    id: "sob-consulta",
    question: "O que é “Produtos sob consulta”?",
    words: ["sob consulta", "produto sob consulta", "produtos sob consulta", "pergunte no whatsapp", "cliente pergunta", "lista de compras", "tirar sob consulta", "desligar sob consulta", "receita medica", "aparece pergunte no whatsapp"],
    answer: "É para loja com muito produto, como farmácia e mercado. O cliente pergunta ou manda a lista, e você responde no WhatsApp. Se os seus itens já estão cadastrados, deixe desligado para o cliente pedir na hora. A chave fica em Minha loja, em O que você vende.",
    href: "/painel/loja?secao=tipo",
    label: "Ver essa opção",
  },
  {
    id: "loja-nao-aparece",
    question: "Por que minha loja não aparece para os clientes?",
    words: ["loja nao aparece", "nao aparece", "minha loja nao aparece", "loja sumiu", "sumiu", "nao acham minha loja", "nao encontro minha loja", "aparecer na busca", "sumiu da busca", "loja em analise", "loja aprovada", "produto nao aparece", "ninguem ve minha loja"],
    answer: "A loja só aparece depois de aprovada, e para quem escolheu a cidade dela. Confira também se tem item à venda e se o nome, a descrição e a categoria dizem o que você faz: a busca usa isso. Se ela já foi aprovada e mesmo assim não aparece, fale com o suporte.",
    href: "/painel/loja?secao=sobre",
    label: "Conferir minha loja",
  },
  {
    id: "pagina-da-loja",
    question: "Como mudo a logo, a capa ou as redes sociais da loja?",
    words: ["logo", "logomarca", "logotipo", "capa", "foto da capa", "foto da loja", "trocar logo", "mudar capa", "cor da loja", "banner", "imagem da loja", "cara da loja", "descricao da loja", "instagram", "facebook", "redes sociais", "colocar foto loja"],
    answer: "Tudo fica em Minha loja. Em Logo, capa e cor você troca as fotos: escolha, enquadre e toque em “Usar assim”. Em Contato e redes sociais ficam o Instagram, o Facebook e o site. Em Nome e descrição, conte o que você faz. Depois de mudar, salve.",
    href: "/painel/loja",
    label: "Abrir Minha loja",
  },
  {
    id: "dados-da-loja",
    question: "Como mudo o nome, o endereço ou o telefone da loja?",
    words: ["nome da loja", "mudar nome da loja", "nome da loja errado", "nome escrito errado", "telefone", "mudar telefone", "telefone errado", "mudar whatsapp", "numero do whatsapp", "mudar numero", "mudar numero whatsapp", "endereco", "endereco da loja", "mudar endereco", "endereco errado", "mudei de endereco", "mudei loja de lugar", "mudar cidade"],
    answer: "Tudo fica em Minha loja. O nome está em Nome e descrição. O telefone e o WhatsApp, em Contato e redes sociais. A rua e o bairro, em Endereço e entrega. Mude e salve. O link da loja continua o mesmo. Se ela tem o selo de verificada, ele sai quando o nome muda, até a gente conferir de novo. Para trocar de cidade, fale com o suporte.",
    href: "/painel/loja?secao=sobre",
    label: "Mudar os dados da loja",
  },
  {
    id: "quanto-custa",
    question: "Quanto custa o Vitraa para a minha loja?",
    words: ["plano", "planos", "meu plano", "mudar de plano", "trocar plano", "limite do plano", "comissao", "cobra comissao", "taxa por venda", "mensalidade do plano", "assinatura"],
    answer: "O Vitraa não cobra comissão sobre os pedidos. O plano da sua loja aparece na tela Plano, com a situação dele e quantos produtos e cupons você já usa. É essa tela que vale: se o seu plano tiver mensalidade ou limite, confira por lá. Ficou com dúvida em algum valor? Fale com o suporte.",
    href: "/painel/plano",
    label: "Ver o meu plano",
  },
  {
    id: "senha-e-email",
    question: "Como troco a senha ou o e-mail de acesso?",
    words: ["senha", "mudar senha", "trocar senha", "esqueci senha", "nova senha", "mudar email", "trocar email", "email de acesso", "login", "minha conta", "sair da conta"],
    answer: "Abra Minha conta. Em Senha, escreva a senha atual, a nova duas vezes e toque em “Alterar senha”. Se você entra com Google ou Apple, ali dá para pedir o link que cria uma senha. Esqueceu a atual? Na tela de entrar, toque em “Esqueci minha senha”. O e-mail de acesso só o suporte troca.",
    href: "/painel/conta",
    label: "Abrir Minha conta",
  },
  /* ------------------------------ pedidos e dia a dia ------------------------------ */
  {
    id: "aceitar-pedido",
    question: "Como aceito e acompanho um pedido?",
    words: ["aceitar pedido", "cade pedidos", "cade meus pedidos", "aceito pedido", "chegou pedido", "pedido novo", "ver pedidos", "onde vejo pedidos", "andamento do pedido", "pedido pronto", "marcar como entregue", "saiu para entrega", "concluir pedido", "historico de pedidos", "pedidos antigos", "chegou pedido nao sei"],
    answer: "Em Pedidos, abra o pedido novo e toque em “Aceitar pedido”. O mesmo botão vai mudando para o próximo passo, até você marcar como entregue ou retirado. Os pedidos terminados ficam no histórico.",
    href: "/painel/pedidos",
    label: "Abrir Pedidos",
  },
  {
    id: "ver-vendas",
    question: "Onde vejo quanto vendi e o que mais sai?",
    words: ["relatorio", "relatorios", "relatorio de vendas", "relatorio de pedidos", "faturamento", "total do mes", "resumo do dia", "ticket medio", "mais pedido", "horario de pico", "desempenho", "visitas da loja"],
    answer: "Em Pedidos, abra Relatório e escolha 7, 30, 90 dias ou tudo. Ali estão quantos pedidos chegaram, o valor deles, os itens mais pedidos e os horários de pico. É o valor dos pedidos, não o dinheiro na sua conta. Não dá para baixar em arquivo. As visitas da loja ficam em Desempenho.",
    href: "/painel/pedidos/relatorio",
    label: "Abrir o relatório",
  },
  {
    id: "pedido-agendado",
    question: "O cliente pode pedir com a loja fechada, para outro dia?",
    words: ["pedido agendado", "agendar pedido", "marcar pedido", "receber pedido agendado", "pedir loja fechada", "pedindo loja fechada", "pedido loja fechada", "pedir fora do horario", "pedir para amanha", "pedido para amanha", "pedir outro dia", "pedir antes de abrir"],
    answer: "Pode, se você ligar. Em Minha loja, abra Horário de funcionamento e ligue “Receber pedido agendado”. Com a loja fechada, o cliente deixa o pedido e escolhe um horário em que você abre. Você confirma quando abrir. Com a chave desligada, ele só consegue pedir com a loja aberta. O item por encomenda segue o prazo dele.",
    href: "/painel/loja?secao=horarios",
    label: "Ligar o pedido agendado",
  },
  {
    id: "avisar-cliente",
    question: "O cliente é avisado do pedido?",
    words: ["avisar cliente", "aviso cliente", "cliente avisado", "cliente sabe", "cliente recebe aviso", "avisar pelo whatsapp", "falar com cliente", "mandar mensagem cliente", "cliente e avisado"],
    answer: "Sim. Quando você muda o pedido de passo, o app avisa o cliente que ligou os avisos. Se ele não ligou, aparece o botão “Avisar pelo WhatsApp” no pedido, com a mensagem pronta. É só tocar e enviar.",
    href: "/painel/pedidos",
    label: "Abrir Pedidos",
  },
  {
    id: "apagar-pedido",
    question: "Como cancelo ou apago um pedido?",
    words: ["apagar pedido", "apago pedido", "excluir pedido", "excluo pedido", "pedido de teste", "cancelar pedido", "cancelo pedido", "recusar pedido", "cancelar", "desistiu do pedido", "pedido errado", "deletar pedido", "cancelar pedido sem querer", "cancelei pedido sem querer", "apagar pedido sem querer"],
    answer: "Abra o pedido e toque em “Cancelar pedido”, com o motivo: o cliente fica sabendo. Para sumir com um pedido de teste, o dono da loja usa “Apagar pedido”. Nenhum dos dois dá para desfazer: se foi sem querer, o cliente faz outro pedido. O estoque e o cupom usados voltam.",
    href: "/painel/pedidos",
    label: "Abrir Pedidos",
  },
  {
    id: "impressora",
    question: "Como conecto a impressora?",
    words: ["impressora", "imprimir", "imprime", "nao imprime", "impressora nao", "conectar impressora", "conecto impressora", "comanda", "etiqueta", "bobina", "bluetooth", "cabo usb"],
    answer: "Abra Impressora e toque em “Conectar impressora”. Funciona por Bluetooth ou cabo USB, no Chrome do Android ou do computador. No iPhone não dá. Depois toque em “Imprimir teste” e ligue “Imprimir sozinho”. Se não sair, confira se ela está ligada, com papel e perto.",
    href: "/painel/impressora",
    label: "Abrir Impressora",
  },
  {
    id: "equipe",
    question: "Como dou acesso a um funcionário ou entregador?",
    words: ["funcionario", "funcionarios", "funcionaria", "equipe", "atendente", "entregador", "ajudante", "outra pessoa", "dar acesso", "outro celular", "convite", "minha esposa acessar", "dividir acesso", "ajudar atender", "ajudar a atender loja"],
    answer: "Em Equipe, toque em “Criar convite” e escolha atendente ou entregador. Mande o link para a pessoa, que vale 7 dias. Cada um entra com a própria conta e só vê a parte dele. Nunca passe a sua senha.",
    href: "/painel/equipe",
    label: "Abrir Equipe",
  },
  {
    id: "avisos",
    question: "Por que não recebo aviso de pedido no celular?",
    words: ["aviso", "avisos", "nao recebo aviso", "aviso de pedido", "notificacao", "notificacoes", "nao recebo notificacao", "nao toca", "celular nao toca", "som do pedido", "nao apita", "ativar avisos", "perdi pedido", "alerta de pedido", "pedido nao aparece", "nao chega pedido", "sem receber pedido", "nao recebo pedido", "pedido nao toca", "nao avisa pedido", "nao avisa chegar pedido"],
    answer: "Em Pedidos, toque no sino do alto e aceite quando o celular perguntar. No iPhone, primeiro coloque o Vitraa na tela de início e abra por lá. Se não perguntar nada, libere as notificações do Vitraa nos ajustes do celular ou do navegador. Para ouvir o toque com Pedidos aberto, deixe em “Som ligado”.",
    href: "/painel/pedidos",
    label: "Abrir Pedidos",
  },
  {
    id: "divulgar",
    question: "Como divulgo minha loja com cartaz e QR code?",
    words: ["divulgar", "divulgo", "divulgacao", "cartaz", "qr", "qr code", "baixar cartaz", "imagem para status", "propaganda", "mais clientes", "postar no status", "colar no balcao", "cartaz balcao"],
    answer: "Em Divulgar, toque em “Baixar cartaz” para imprimir com o QR code da sua loja. Lá também tem imagem para o status e a mensagem pronta para o WhatsApp. Cole o cartaz no balcão, no caixa ou na sacola.",
    href: "/painel/divulgar",
    label: "Abrir Divulgar",
  },
  {
    id: "link",
    question: "Qual é o link da minha loja?",
    words: ["link", "link da loja", "link da minha loja", "endereco da loja na internet", "copiar link", "mandar link", "compartilhar loja", "site da loja", "link na bio"],
    answer: "Em Divulgar, toque em “Copiar link” e cole onde quiser: no WhatsApp, na bio do Instagram ou no status. Quem abre cai direto na sua página, sem precisar procurar.",
    href: "/painel/divulgar",
    label: "Copiar o link",
  },
];

const BY_ID = new Map(GUIDE_TOPICS.map((t) => [t.id, t]));
export const topicById = (id: string): GuideTopic | undefined => BY_ID.get(id);

/** Que loja é: decide os assuntos que servem */
export type TopicPlace = { service: boolean; vehicles: boolean; food: boolean; /** roupas e calçados, com quantidade por tamanho */ fashion?: boolean; /** tem a área de pacientes */ clients?: boolean; /** os jeitos por mês do cadastro desta loja (trade-fill). Ausente = não se sabe, valem os dois */ month?: MonthWays };
/** Na loja de roupa, estes têm resposta própria: a quantidade é por tamanho, e não num número só */
const NOT_FASHION: ReadonlySet<string> = new Set(["tamanhos", "sabores", "estoque", "esgotado"]);

/** Quem só tem um dos dois jeitos por mês pergunta com as palavras de qualquer um, e ouve o que está na tela dela */
const both = (id: string, other: string): GuideTopic => ({ ...BY_ID.get(id)!, words: [...BY_ID.get(id)!.words, ...BY_ID.get(other)!.words] });
const ONLY_MONTHLY: GuideTopic = both("por-mes", "curso");
const ONLY_COURSE: GuideTopic = both("curso", "por-mes");
function byMonth(t: GuideTopic, month: MonthWays | undefined): GuideTopic[] {
  if (!month) return [t];
  if (t.id === "por-mes") return month.monthly ? [month.course ? t : ONLY_MONTHLY] : [];
  if (t.id === "curso") return month.course ? [month.monthly ? t : ONLY_COURSE] : [];
  return t.id === "matricula" && !month.course ? [] : [t];
}

/** Para quem tem pacientes, "o relatório" é o deles; o das vendas continua com o nome inteiro */
const SALES: GuideTopic = { ...BY_ID.get("ver-vendas")!, words: [...BY_ID.get("ver-vendas")!.words.filter((w) => w !== "relatorio"), "relatorio vendas", "relatorio pedidos"] };
const REPORT: GuideTopic = { ...BY_ID.get("paciente-relatorio")!, words: [...BY_ID.get("paciente-relatorio")!.words, "relatorio"] };
const withClients = (t: GuideTopic): GuideTopic => (t.id === SALES.id ? SALES : t.id === REPORT.id ? REPORT : t);

/** Os assuntos que servem para esta loja */
export function topicsFor(place: TopicPlace): GuideTopic[] {
  // quem já ligou não precisa ouvir como liga; quem presta serviço tem a agenda no lugar do pedido agendado
  const done: Record<string, boolean> = { "ligar-servico": place.service, "ligar-garagem": place.vehicles, "pedido-agendado": place.service };
  return GUIDE_TOPICS.filter((t) => (!t.needs || place[t.needs]) && !done[t.id] && !(place.fashion && NOT_FASHION.has(t.id))).flatMap((t) => byMonth(place.clients ? withClients(t) : t, place.month));
}
