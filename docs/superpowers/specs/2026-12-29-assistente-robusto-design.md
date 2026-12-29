# Assistente do lojista, segunda parte: revisa a loja, tira dúvida e lembra da conversa

Pedido: deixar mais forte o agente que ajuda a loja a cadastrar produtos ou mostrar o serviço.

## Por que
A primeira parte só serve para quem quer contar um caso do zero. Quem já tem loja montada continua sozinho em três situações:
1. **A loja está com algo errado e o dono não sabe.** Exemplo real de situação: dezenas de itens cadastrados e a chave "Produtos sob consulta" ligada, então o cliente lê "pergunte no WhatsApp" antes do cardápio.
2. **A pessoa tem uma dúvida**, não uma história: "como coloco meio a meio?", "a foto não vai", "como mostro antes e depois?".
3. **Pede uma mudança** e a sugestão volta diferente no que ela não pediu, porque a IA não vê a sugestão anterior.

## O que muda
### Uma caixa só
A mesma caixa recebe história, pergunta ou problema. A pessoa não escolhe o tipo. A resposta é um plano (`GuidePlan`), uma resposta (`GuideAnswer`) ou "não deu" (`GuideNothing`).

### Dúvida e problema (`GuideAnswer`)
- Base: `store-guide/topics.ts`, com assuntos do painel escritos a partir da regra real do código. Cada um tem pergunta, palavras, resposta, tela e rótulo do botão.
- Com IA: ela recebe os assuntos e responde só com o que está neles, em até 4 frases, citando de 1 a 3 assuntos. O código confere: assunto existe, sem valor, link ou telefone inventado, tamanho. Sem assunto que sirva, não inventa: oferece o suporte.
- Sem IA: escolhe o assunto pelas palavras. Em dúvida, mostra até 3 para tocar.
- Sempre termina com o botão da tela certa. "Falar com o suporte" aparece quando nada serviu ou quando é problema.

### Memória da sugestão (`GuideTalk.before`)
O pedido de mudança leva a sugestão que está na tela, já com nomes, preços digitados e o que foi desmarcado. A IA muda só o que foi pedido. O que o dono digitou na tela conta como escrito por ele na conferência de preço. O servidor confere o formato e os tamanhos. As regras locais também partem dela.

### Revisão da loja (`store-review`)
- Regras puras sobre fatos do banco, sem IA, na hora. Cada achado diz o que o cliente vive e traz um botão que resolve.
- Três pesos: `stops` (o cliente não consegue ou desiste de pedir), `hurts` (atrapalha), `better` (melhora).
- Fatos: sob consulta com cardápio pronto, sem horário, loja pausada, sem item disponível, itens com problema de cobrança (conferente), sem foto, esgotados há tempo, nome repetido, seções quase iguais, entrega ligada sem taxa nem bairro, sem forma de pagamento, sem logo ou capa, descrição vazia, quem ganha com foto sem nenhum trabalho mostrado.
- Um toque resolve só o que é reversível e claro: desligar "sob consulta". O resto abre a tela.
- Aparece no começo do Assistente; "sob consulta" com cardápio também no Início do painel.
- Não repete o que a loja escolheu de propósito, e não promete vendas.

### Página da loja sob consulta
Loja com "sob consulta" e 10 ou mais itens à venda mostra o cardápio primeiro, com o nome normal, e a consulta depois, como "Não achou o que procura?". A escolha da loja continua valendo.

### Trabalhos
- Cada ideia ganha até 3 fotos para tirar (`shots`) e um texto pronto (`text`) só com o que a pessoa contou.
- "Mostrar este trabalho" abre o cadastro já com título, tipo e texto, e com a lista de fotos à vista.

### Itens
- Preço por opção (P, M, G) ganha campo para corrigir.
- Item que já existe ganha "Editar", que abre o item.

## O que não muda
Nada é gravado sem a pessoa tocar. Nunca sugere valor. Sem nome de loja ou de pessoa para a IA. Limites da primeira parte. Sem migração.
