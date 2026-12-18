# Pedir avaliação depois do pedido

## Por quê
Avaliação passa confiança e ajuda o primeiro pedido de quem ainda não conhece a loja. Hoje o
cliente só é convidado a avaliar em "Meus pedidos", e só se tiver conta. A tela de acompanhamento
do pedido não pede avaliação, e é lá que o cliente está quando o pedido termina e para onde leva o
aviso "Pedido entregue · Conte como foi". Pedido feito sem conta não pode virar avaliação: a regra
é "só quem comprou avalia", e o pedido não fica ligado à conta que a pessoa cria depois.

## O que muda
1. **Tela do pedido (`/pedido/[id]`):** quando o pedido fica concluído (inclusive enquanto a pessoa
   olha a tela), aparece o cartão **"Como foi?"** com 5 estrelas, igual ao de "Meus pedidos".
   - Ele não aparece se a pessoa logada já avaliou essa loja, se a loja não está ativa ou se a
     pessoa logada é a dona da loja.
2. **Cada estrela leva a `/pedido/[id]/avaliar?t=<código>&nota=<n>`**, que:
   - **sem login:** manda para `/entrar?next=…` e volta para o mesmo endereço depois de entrar ou
     criar a conta (o `next` já é aceito pelo login, pelo cadastro e pelo Google/Apple);
   - **com login:**
     - se o pedido é da pessoa, segue;
     - se o pedido foi feito **sem conta** e o código do acompanhamento confere, o pedido **passa a
       ser da conta** (aparece em "Meus pedidos" e libera a avaliação);
     - se o pedido é de **outra conta**, volta para a tela do pedido sem mexer em nada;
   - pedido ainda não concluído ou loja inativa: volta para a tela do pedido;
   - dona da loja: volta para a tela do pedido;
   - no fim, abre `/loja/<slug>?nota=<n>#avaliacoes` com a nota já marcada (formulário que já existe).
3. A regra de quem pode avaliar não muda: `submitReview` continua exigindo compra concluída.

## Regras
- O código do acompanhamento (`t`) é a prova de que a pessoa fez o pedido, a mesma que já dá
  acesso à tela do pedido. O pedido só muda de dono quando estava **sem conta**
  (`updateMany where userId null`). Pedido de outra conta nunca é tomado.
- A ligação é feita por GET num link comum (`<a>`, sem pré-carregamento do Next), sem efeito além
  de ligar um pedido sem dono a quem tem o código.
- `/pedido/[id]/avaliar` é uma **página** que só redireciona, e não uma rota de API: depois do login
  o app volta pela navegação interna, que só segue o redirecionamento de páginas.
- Nota fora de 1 a 5 vira "sem nota" (abre a avaliação sem estrela marcada).
- O cartão de fidelidade não é recalculado ao ligar o pedido depois (o selo só conta na conclusão).

## Abordagens consideradas
- **Cartão na tela do pedido e ligação do pedido sem conta pelo código (escolhida):** alcança quem
  pediu sem conta, que é a maioria dos primeiros pedidos, e reaproveita o formulário de avaliação.
- **Avaliação sem conta (só com o código):** mais fácil para o cliente, mas abre espaço para
  avaliação sem identidade e mexe na regra "uma por pessoa por loja". Fica de fora.
- **Só o cartão para quem tem conta:** simples, mas não ajuda quem pediu sem conta.

## Fora do escopo
- Lembrete por push ou e-mail dias depois para quem não avaliou.
- Ligar automaticamente à conta, por telefone ou e-mail, os outros pedidos feitos sem conta.
