# Aviso da sacola no início, mais completo

**Pedido do Bruno:** "Melhore esse aviso da sacola." (o cartão "Sua sacola está esperando" do início, entregue no lembrete de sacola).

## O que muda para quem usa

- O cartão mostra o **logo da loja**, se ela está **aberta agora** ("Aberto até 23:30") ou quando abre ("Abre hoje às 18:00"), **fotos dos itens** (até 3, a última vira "+N"), os **nomes** ("Smash Duplo e Combo Família", "A, B e mais 2") e o **subtotal** com o preço atual do cardápio.
- **"Continuar pedido"** leva à loja **com a sacola já aberta** (`?sacola=1`, que some da URL). A notificação do lembrete usa o mesmo link.
- Loja que saiu do ar (suspensa, apagada): o cartão some, em vez de levar a uma página vazia.
- Se a consulta falhar (sem rede, limite de pedidos), fica o cartão simples de antes, com a quantidade de itens.

## Como

- Ação `cartPreview` (sem login, só leitura): recebe a loja e as linhas (produto, quantidade, escolhas; nada de observação), até 80 linhas; limite de 60 consultas a cada 10 min por IP.
- `getCartPreview` faz a mesma conta da sacola (`resolveLines` + `subtotalOf`) a partir do catálogo atual; produtos de outra loja, indisponíveis ou de receita não entram.
- A última prévia fica guardada na página: voltar ao início não consulta de novo.

## Abordagens consideradas

1. **Prévia pelo servidor (escolhida):** preço e foto atuais, a mesma regra da sacola, e descobre loja fora do ar.
2. Guardar nome, foto e preço no próprio aparelho ao adicionar: sem consulta, mas o preço envelhece e a sacola antiga não tem esses dados.
3. Só melhorar o visual com o que já existe no aparelho: não dá subtotal nem fotos.
