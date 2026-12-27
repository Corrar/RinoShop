# Como você cobra? (cadastro de itens)

## Por quê
Cada negócio mostra e cobra de um jeito (preço fixo, cento, kg, a partir de, orçamento). O cadastro tinha um
formulário só: ninguém usava as opções, quem vende por cento repetia o item para cada quantidade, e não havia
preço por kg. Agora a loja responde "Como você cobra?" e o app pergunta só o que aquele jeito precisa.

## Os cinco jeitos
| Jeito | O que grava | O cliente vê |
|---|---|---|
| Por quantidade | grupo de opções `role: "pack"` (Meio cento, Cento…) | "a partir de R$ 75,00 o meio cento" |
| Por kg ou medida | `Product.measure` | "R$ 60,00 o kg" |
| Preço fixo | como antes | "R$ 12,00" |
| A partir de | `priceType: FROM` | "a partir de R$ 90,00" |
| Sob orçamento | `priceType: QUOTE` (com valor de referência opcional em `price`) | "Pedir orçamento" |

O jeito de um item já salvo é **deduzido** do que está gravado (`chargeMode` em `lib/charge-mode.ts`): não há coluna para isso, e os
itens antigos continuam valendo sem mudar nada.

## Preço por sabor (ou tamanho, material, modelo)
Grupo de opções `role: "flavor"`, escolha obrigatória de 1. O nome do grupo é da loja ("Sabor", "Tamanho", "Material"…).

`Product.price` é sempre a **combinação mais barata**; as escolhas guardam só a diferença, nunca negativa:
- com `pack` e sem `flavor`: a diferença fica em cada quantidade (`price`);
- com os dois: as quantidades ficam com `price: 0` e cada sabor tem `by: { [id da quantidade]: diferença }`. Meio cento
  R$ 75/90 e cento R$ 130/155 não cabem numa soma simples;
- por medida: a diferença do sabor é por unidade da medida (`per: true`);
- `tier` é o nome do grupo de sabores que dividem o mesmo preço ("Tradicional", "Especial").

Acabamento ou material (grupos comuns): `per: true` soma por kg; sem ele, soma uma vez só; preço 0 = já incluso.

## Medida
`measure: { unit, min, step, weigh, serves? }`. `min`, `step` e a quantidade pedida são **inteiros em milésimos da unidade**
(2 kg = 2000). `unit`: kg, 100g, l, m, m2, hora, diaria. `weigh`: o valor só fecha quando a loja pesa/mede (padrão ligado
em kg, 100 g e m²). Sem controle de estoque.

Na sacola, a linha por medida tem `qty: 1` e `amount`; o "+" e o "−" mudam o `amount` de `step` em `step`, e o mesmo item
com as mesmas escolhas soma. O servidor recusa um `amount` fora do mínimo ou do passo.

A quantidade vai para todos os lugares que já mostram as opções como uma escolha de id `med_…` ("2 kg"), a mesma ideia do
combo (`vem_…`). Assim painel, aviso, papel e WhatsApp dizem quanto é, sem tela esquecida.

A sacola guarda a medida junto da quantidade (`StoredLine.unit`): 300 g continuam 300 g se a loja passa a vender por kg, e o
servidor recusa quantidade enviada em outra medida. Quando não dá para converter (3 unidades de um item que virou kg), a linha
mostra "Este item mudou, confira a quantidade." e o pedido só vai depois que o cliente confere.

## Promoção com preço por sabor
A promoção baixa o preço base; cada sabor tem então um desconto diferente em porcentagem. Por isso o que vai riscado é a faixa antiga
inteira e o selo diz "Promoção", sem número (`promoOf` e `promoLabel` em `lib/price-type.ts`, usados no site e no painel).

## Prazo de encomenda
Sob orçamento não tem prazo no cadastro (ele sai na resposta da loja): item novo não herda o do último, e trocar um item para esse
jeito tira o que ele tinha. Item que já estava salvo sob orçamento com prazo mostra esse prazo, com o botão para tirar. Os textos
não falam em fornecedor: vale para quem faz o próprio bolo.

## Valor aproximado e pesagem
Linha com `weigh` tem `priceType: "ABOUT"` (só na linha e no pedido, nunca no produto) e o total aparece com "≈".
- O Pix do pedido espera a pesagem (não dá para pagar um valor que vai mudar).
- A loja confirma o peso ao marcar "Pronto": o campo já vem com o que o cliente pediu. Pesar refaz linha, subtotal, cupom
  de porcentagem e total, tira o "≈" e avisa o cliente com o total. O servidor não deixa passar para Pronto sem isso.
- Dá para corrigir o peso com o pedido Pronto enquanto o cliente não pagou nem avisou que pagou.
- Mais de 15% acima do pedido, ou menos da metade dele: a tela pede para conferir antes e exige um segundo toque.
- Troco pedido menor que o novo total continua no pedido e aparece como "troco a combinar (pediu para R$ X)" para a loja, o
  entregador e o cliente (`lib/change-for.ts`).
- "O cliente foi avisado" só aparece quando há por onde avisar (aparelho inscrito ou conversa aberta no WhatsApp da loja). Sem isso a
  loja recebe o link "Avisar pelo WhatsApp" com a mensagem pronta.
- "Já paguei" leva o valor que estava na tela; se a loja corrigiu o peso nesse meio tempo, é recusado e a tela mostra o valor novo.

## Fora desta entrega
Sinal/entrada antes de pronto; estoque por kg; combo com item por kg ou por quantidade; criar itens por kg pela foto do cardápio.
