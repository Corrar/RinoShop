# Assistente do lojista: entende o caso e sugere como cadastrar

## Por quê
Quem abre a loja sabe o que vende, mas não sabe traduzir isso para o cadastro. Hoje o app pergunta "Como você cobra?" item a item e o Conferente avisa quando o item já está errado. Falta alguém que ouça o caso inteiro ("faço bolo de festa e vendo fatia na sexta", "sou pintor e cobro por metro") e diga: cadastre assim, mostre assim.

## O que é
Página **Assistente** (`/painel/assistente`), no painel da loja:
1. A pessoa conta, com as palavras dela, o que vende ou faz. Há exemplos do ramo para tocar.
2. O assistente responde com o que entendeu, o caminho sugerido e o motivo. Se falta algo que muda a sugestão, pergunta com respostas prontas para tocar (até 3 perguntas por vez, até 2 rodadas; sempre dá para seguir sem responder).
3. Mostra os itens já montados com o jeito certo de cobrar. O preço só vem preenchido se a pessoa disse; o resto ela completa ali.
4. "Colocar na loja" grava os itens marcados. O que não é item vira passo com botão que abre a tela certa: Trabalhos (com ideias do que fotografar), Agenda, Aulas, Veículos, Ler cardápio, Sob consulta, Encomenda.
5. "Mudar alguma coisa" refaz a sugestão com o pedido da pessoa.

## Regras
- A IA sugere; o código confere. Preço, sabor, quantidade e medida só entram se estiverem no texto da pessoa (história ou respostas). O assistente nunca inventa nem sugere valor.
- Nada é gravado sem a pessoa tocar em "Colocar na loja". Nunca muda nem apaga item que já existe; nome repetido fica de fora. Nunca muda ajuste da loja sozinho.
- Tudo reaproveita o Conferente: um item sugerido é `ItemFix` + `ItemAsk[]`, completado por `completeFix` e gravado por `fixProduct`.
- Sem IA (chave ausente, cota, demora, erro): regras locais montam a sugestão pelo texto (`suggestMode`), e a tela funciona igual.
- Remédio, saúde: sem antes e depois, sem promessa de resultado. Produto proibido ou que não dá para entender: diz isso com educação e aponta o cadastro comum.
- Texto da pessoa é dado, nunca instrução. A resposta da IA é limpa: sem link, telefone, valor inventado, HTML.
- Português simples, frases curtas, sem travessão. Celular de 360 a 420 px primeiro, claro e escuro.

## Caminhos usados
Itens (preço fixo, quantidade, medida, a partir de, orçamento), Trabalhos realizados (`/painel/trabalhos`), Agenda (`/painel/agenda`), Curso com mensalidade (cadastro de produto, jeito "Mensalidade"), Veículos (`/painel/veiculos`), Ler cardápio (`/painel/produtos/foto`), Produtos sob consulta e Entrega (Minha loja).

## Decisões
- Uma chamada por rodada, sem conversa guardada no servidor: a tela manda a história e as respostas. Nada novo no banco.
- Abordagens descartadas: chat livre (lento no celular e difícil de virar cadastro) e questionário fixo (não entende casos misturados).
