# Ajudante das peças (Modo Roupas inteligente)

## Pedido
"Deixe o modo roupas mais inteligente, se for necessário coloque um agente personalizado para automatizar tarefas, auxiliar e entender a situação e fazer a melhor escolha."
Continua valendo: gerenciamento fácil, pouca poluição visual, organizado.

## Por quê
Hoje a loja ainda decide e digita quase tudo: a seção de cada peça, a numeração, qual foto é de qual peça, qual linha abrir para baixar uma venda, o que repor e o que está encalhado. O ajudante faz isso e a pessoa só confirma.

## Caminhos considerados
1. Um chat com a IA dentro do Modo Roupas. Entende de tudo, mas é lento, custa em cada toque e enche a tela.
2. Só regras. Rápido e de graça, mas não vê foto nem entende frase fora do comum.
3. **Escolhido:** regras decidem na hora e de graça; a IA entra só onde precisa ver (fotos) ou ler uma frase difícil. Não há tela nova: o ajudante aparece no lugar certo das telas que já existem. Sem IA, tudo continua funcionando.

Uma chamada por pedido, com a resposta presa a uma ferramenta de formato fixo. Não é um agente que chama ferramentas sozinho no servidor: a IA nunca escreve no banco.

## Regra das telas
Um cartão do ajudante por vez, com um botão. Nada de aba nova. O que ele fez sozinho sempre tem "Desfazer".

## 1. Novas peças: ele lê as fotos
Para cada foto a IA devolve: peça, detalhe, cor, estampa (listas fechadas, como hoje), a seção (uma das opções que a tela mandou), o preço se houver etiqueta legível, e de qual outra foto do lote ela é a mesma peça.
- **Seção sozinha.** Vale, nesta ordem: a que a pessoa pôs na peça, a de "Igual para todas", a do ajudante. Com IA, "Igual para todas" pode ficar sem seção.
- **Fotos da mesma peça se juntam.** Frente, costas, detalhe e etiqueta viram uma peça com até 6 fotos. O mesmo modelo em outra cor vira uma peça com as cores, e cada foto fica ligada à sua cor. A lista diz "3 fotos"; dentro da peça, "Separar" desfaz.
- **Preço da etiqueta.** Entra preenchido e a linha diz "Preço da etiqueta", para a pessoa conferir. Sem etiqueta legível, nada é inventado.
- **O de costume.** Pelo histórico da loja, "Igual para todas" oferece, num toque, os tamanhos que ela costuma pôr naquela seção. Quantidade nunca é inventada: 1 de cada, como já é, e só depois do toque. Bolsa, cinto e boné entram como tamanho único, com 1.

## 2. Peças: a busca entende o que aconteceu
O mesmo campo de busca. "vendi a blusa preta M", "chegou 3 P e 2 M do vestido floral", "vestido midi por 79,90", "tira a saia jeans da loja".
- Vira um cartão com o que ele entendeu: ação, peça com foto, tamanho e quantidade. Um botão confirma. Nada muda antes disso.
- Faltou o tamanho ou há mais de uma peça parecida: ele mostra as opções para tocar. Nunca escolhe no escuro.
- Regras primeiro, no aparelho, na hora. Só quando a frase parece um pedido e as regras não fecham, o botão "Entender" chama a IA, que recebe a lista das peças numeradas e devolve números.
- Depois: aviso com "Desfazer".
- A busca normal melhora: "vestido M" mostra só vestidos que têm M.

## 3. Peças: a melhor coisa a fazer agora
No lugar do aviso de hoje, um cartão só, escolhido por regras com os dados da loja, nesta ordem:
1. o que trava a venda (já existe);
2. peças pela metade no aparelho (já existe);
3. cliente esperando: pediram "avise-me" de peça esgotada → Repor;
4. o tamanho que mais sai acabou numa peça que ainda vende → Repor;
5. peça que está vendendo rápido e está na última → Repor;
6. paradas: 45 dias sem vender → Baixar o preço (abre as peças marcadas e os descontos 10, 20 e 30%);
7. sem quantidade informada → Contar;
8. sem novidade há 14 dias → Novas peças;
9. limite do plano e conferência do cadastro (já existem).
"Agora não" esconde aquele cartão por 7 dias, no aparelho. O texto traz o motivo com o número real ("Saíram 4 no M em 30 dias"). Não promete venda.

## 4. Automático (a loja liga)
Na folha de "Baixar o preço": "Fazer isso sozinho toda semana". Desligado de fábrica.
- Uma vez por semana, de manhã, junto do resumo do dia (sem cron novo), o ajudante põe o desconto escolhido nas peças paradas há 45 dias que não têm promoção. Até 20 por vez.
- Não mexe em peça que já está em promoção, nem na que o dono tirou o desconto do ajudante.
- Avisa por push e, em Peças, o cartão diz quantas baixou, com "Desfazer" e "Desligar".

## Dados
- `Product.photos` Json `[{ url, c? }]`: as outras fotos (a principal continua em `imageUrl`); `c` = id da cor. Até 5.
- `PieceMove` { id, storeId, productId, sizeId, colorId, qty, kind, createdAt }: venda no balcão (COUNTER) e reposição (RESTOCK). Serve para saber o que gira. "Desfazer" apaga a linha. Vendas pelo app saem dos pedidos.
- `Store.pieceAgent` Json `{ auto: { on, pct }, last: { at, items: [{ id, promo }] }, kept: [ids] }`.
- Migração só acrescenta.

## Página da loja
A ficha da peça mostra as fotos, uma do lado da outra, para passar com o dedo; escolher a cor leva à foto dela. Uma foto só: igual a hoje. Nas grades, nada muda.

## Segurança e custo
- A IA recebe fotos e nomes de peças; nunca nome da loja, do dono ou de cliente, nem telefone. Texto na foto ou no nome da peça é dado, não instrução.
- Tudo o que ela devolve é conferido: número de peça que existe na lista daquela loja, tamanho e cor que a peça tem, quantidade de 1 a 99, preço dentro do limite. O servidor confere o dono de novo e usa as mesmas travas do "Vendi" e do "Repor".
- Cotas próprias por pessoa e por dia. Acima da cota ou sem IA, valem as regras, sem erro na tela.

## Fora deste trabalho
Código de barras, provar em casa, conversa livre com a IA, botão de voz próprio (o teclado do celular já tem o microfone), comandos na tela do atendente.

## Pronto quando
Uma loja de teste escolhe 8 fotos (duas da mesma peça, duas do mesmo modelo em cores diferentes, uma com etiqueta) e só completa o que não dá para ver; escreve "vendi a blusa preta M" e confirma; recebe o cartão certo para cada situação; liga o automático e desfaz; e o cliente passa as fotos na ficha.
