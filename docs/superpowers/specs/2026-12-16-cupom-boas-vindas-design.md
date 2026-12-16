# Cupom de boas-vindas — desenho

Data: 16/12/2026. Aprovado pelo Bruno ("Cupom de boas-vindas").

## Por quê

Um desconto no primeiro pedido é o empurrão mais simples para alguém experimentar uma loja pelo app. O painel
já oferece o modelo "Boas-vindas: 10% na primeira compra", mas a regra não existe: o cupom vale uma vez para
qualquer cliente, inclusive quem já comprou várias vezes. A promessa escrita no cupom precisa ser verdade.

## O que entra

1. **Regra "só no primeiro pedido"** em cada cupom (`Coupon.firstOrderOnly`). O cupom vale quando o cliente
   ainda não tem nenhum pedido (não cancelado) naquela loja.
2. **Quem paga é a loja**, como em todo cupom: o Vitraa não processa pagamento.
3. **Precisa de conta.** Sem conta não dá para saber se é o primeiro pedido; a sacola pede para entrar.
4. **Servidor confere no envio**, dentro da transação do pedido, por conta e por WhatsApp. Pedido cancelado
   não conta: o cliente pode usar de novo.
5. **Na vitrine:** o cupom aparece com "Primeiro pedido". Para quem já comprou na loja, ele não aparece.
6. **No painel:** opção "Só para o primeiro pedido do cliente" no formulário do cupom; o modelo "Boas-vindas"
   já vem com ela ligada; a lista de cupons mostra a marca.

## Fora do escopo

- Cupom pago pelo Vitraa ou válido em várias lojas.
- Indique um amigo.
- Mudar cupons que já existem (continuam como estão; a loja liga a opção se quiser).

## Abordagens

1. **Opção por cupom, conferida por pedidos anteriores na loja (escolhida).** Reaproveita cupons, limites e a
   trava que já existem. Custo: uma contagem a mais no envio, só para cupons com a opção.
2. **Cupom automático da plataforma para toda loja.** Tiraria a decisão do lojista, que é quem paga o desconto.
3. **Só mudar o texto do modelo** para não prometer "primeira compra". Honesto, mas tira o incentivo.

## Decisões de construção (do Claude)

- Migração aditiva `20270103000100_coupon_first_order`: `Coupon.firstOrderOnly BOOLEAN NOT NULL DEFAULT false`.
- `firstOrderOnly` implica uma vez por cliente (o formulário liga as duas juntas).
- A vitrine recebe `returning` (cliente logado com pedido não cancelado na loja) para a sacola calcular igual
  ao servidor.
