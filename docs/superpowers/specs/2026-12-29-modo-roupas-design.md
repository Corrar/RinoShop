# Modo Roupas

## Por quê
Loja de roupa tem giro rápido, muita peça dobrada e pouca unidade por tamanho. Hoje cada peça entra uma a uma, o estoque é um número só por item (com 1 P, 1 M e 1 G o app vende três P), a peça nova cai no fim da lista e não há como baixar rápido a venda do balcão.
O dono do app pediu: gerenciamento fácil, sem poluição visual, organizado.

## Regra das telas
Uma ação principal por tela. O resto fica num menu "Mais". Nada de aviso, contador ou cartão que não ajude a vender ou repor. Texto curto.

## Quem tem
Loja cuja categoria é moda ou calçados (`fashion`, em `src/lib/verticals.ts`). Liga sozinho, sem chave nova. As outras lojas não mudam em nada.

## O que muda

### 1. Quantidade por tamanho e cor
- Tabela nova `ProductVariant` { id, productId, sizeId, colorId?, qty }, única por (productId, sizeId, colorId). `sizeId` e `colorId` são os ids das escolhas dos grupos Tamanho e Cor de `Product.options`.
- `Product.stock` vira a soma das variações, gravada na mesma transação. Assim "Última unidade", "Esgotado" e "Para repor" continuam valendo.
- O pedido baixa a variação com `UPDATE … WHERE qty >= n`, na ordem do id, e guarda qual variação baixou. Cancelar devolve a mesma variação.
- O servidor decide a variação pelas escolhas do pedido; nunca confia em id de variação vindo do aparelho.
- Na ficha: tamanho sem unidade aparece riscado e não dá para tocar; ao escolher a cor, os tamanhos se ajustam. A sacola não passa da quantidade da variação.
- Peça sem variações segue como hoje. Peça de tamanho único usa só `Product.stock`.

### 2. Novas peças (várias fotos de uma vez)
- Escolher até 30 fotos; cada foto vira uma peça. Dá para tirar uma foto da lista.
- No topo, "Igual para todas": seção, preço e tamanhos. Cada peça mostra só foto, nome, preço e tamanhos com quantidade; toca para mudar. Cor fica dentro da peça.
- O nome vem sugerido pela IA que o app já usa (descreve só a roupa, nunca a pessoa). Sem IA ou com falha, vem da seção ("Vestido"), e a loja pode mudar. Preço nunca é inventado: sem preço, a peça não é publicada e a tela mostra qual falta.
- As que estão completas são publicadas; as outras ficam na tela. Tocar duas vezes não cria em dobro. O rascunho sobrevive se o celular fechar o app.
- Limite de envio de fotos igual ao da garagem (240 por hora). Loja em análise continua com 8.

### 3. Peças (a lista da loja)
- Cabeçalho: "Peças", busca e o botão "Novas peças". Organizar, Importar, Ler tabela e Adicionais vão para "Mais".
- Três abas: À venda, Acabando (1 unidade) e Vendidas.
- Cada linha: foto, nome, preço, tamanhos com quantidade ("P 1 · M 2") e o botão "Vendi".
- Em Vendidas, o botão é "Repor".

### 4. Vendi (balcão)
- Peça com uma só variação e uma unidade: um toque baixa, com "Desfazer".
- Com mais de uma: abre uma folha pequena com os tamanhos (e cores) que têm unidade; um toque baixa 1, com "Desfazer".
- Mesma baixa segura do pedido. Se um pedido levou a última antes, a tela avisa e se atualiza.
- O atendente também tem, na página da equipe, com busca e foto.
- Não cria pedido nem entra nas vendas do painel.

### 5. Página da loja
- Peças em duas colunas com foto grande, nome, preço e tamanhos que têm.
- "Novidades" no topo: peças criadas nos últimos 14 dias, no máximo 12, só quando existem outras peças além delas.
- Dentro da seção, a mais nova vem primeiro, a menos que a loja tenha organizado à mão.
- Filtro por tamanho: uma fileira, só com os tamanhos que têm unidade.
- Peça vendida sai da página. O link direto para ela mostra "Vendida" e as parecidas. "Avise-me quando voltar" não aparece em peça de uma unidade só.

## Assistente e revisão
O Assistente responde como cadastrar roupa (novidades uma a uma, roupa dobrada por modelo) e leva às telas novas. A revisão da loja avisa peça com tamanhos e sem quantidade.

## Fora deste trabalho
Várias fotos por peça, provar em casa, reserva sem pedido, código de barras, venda de balcão nos relatórios.

## Cuidados
- Migração só cria a tabela; data depois das que já existem e das que estão em PR aberto.
- Peça antiga com Tamanho/Cor e estoque único continua vendendo até a loja informar as quantidades.
- Renomear um tamanho mantém o id e a quantidade; apagar um tamanho apaga a variação e refaz a soma.
- Funciona junto com promoção, cupom, combo e "cliente monta cada um" (roupa com variação não entra em combo montado nesta versão; o cadastro explica).
- Lista grande (300 peças) precisa abrir rápido no celular: medir e carregar as fotos aos poucos.
- Claro e escuro, 420 px, toque de 44 px, leitor de tela.

## Pronto quando
Uma loja de teste cadastra 20 peças a partir de 20 fotos, vende um P no balcão, recebe pedido de um M, o cliente não consegue pedir o que acabou, e o cancelamento devolve a unidade certa.
