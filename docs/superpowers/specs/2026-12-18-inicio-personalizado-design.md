# Início personalizado — desenho

Segunda parte da frente "endereços na conta + início personalizado + lembrete de sacola". Bruno autorizou seguir sozinho até o merge. Tamanho: mudança pequena (uma consulta nova e dois blocos no início), então o desenho é curto.

## Por quê

Quem volta ao Vitraa quase sempre quer uma de duas coisas: saber como está o pedido de agora ou repetir o de sempre. As duas já existem, mas ficam em "Meus pedidos", fora do início. Hoje o início já chama a pessoa pelo nome e tem um trilho "Peça de novo", mas ele mostra as **favoritas**, não os pedidos. O iFood abre com o pedido em andamento e com "Pedir de novo" logo no topo. É isso que falta.

## O que o cliente vê

1. **Pedido em andamento**: um cartão logo abaixo do título e das pílulas de atalho.
   - Com login: até 2 pedidos da conta feitos pelo app, com status Enviado, Aceito ou Pronto, criados nas últimas 24 horas.
   - Sem login: até 2 pedidos deste aparelho das últimas 24 horas. O status vem da mesma consulta que "Meus pedidos" usa, e só aparecem os que ainda estão em aberto.
   - O cartão mostra o logo e o nome da loja, "Pedido #12 · Entrega", o status em destaque ("Em preparo") e a barra de 4 etapas igual à de "Meus pedidos". Um toque abre o acompanhamento.
2. **Peça de novo**: só com login.
   - Mostra até 8 lojas dos pedidos da conta que não foram cancelados nem apagados, uma por loja, cada uma com o pedido mais recente.
   - Entram só lojas que aparecem na vitrine da cidade escolhida. Pedido pelo WhatsApp também conta, porque "Meus pedidos" já deixa repetir.
   - Cada cartão mostra o logo, o nome, os itens resumidos ("2× X-Burguer, 1× Coca"), aberta ou fechada e o botão **Pedir de novo**. O botão leva para a loja com a sacola remontada, pelo `?pedido=` que já existe.
   - O bloco fica logo depois das categorias e antes dos banners patrocinados.
3. **Favoritas**: o trilho de hoje passa a se chamar **"Suas favoritas"** e não repete loja que já está em Peça de novo.

## Regras

- Nada pessoal entra em cache público: a consulta é por pessoa e fica fora do `memo` das consultas públicas.
- É uma consulta a mais por visita com login (o índice `userId, createdAt` já existe), limitada aos últimos 60 pedidos.
- Pedido sem itens que dê para ler não entra em Peça de novo.
- Sem pedidos, nenhum bloco novo aparece e o início fica igual ao de hoje.
- Pedido de outra conta nunca aparece: a consulta filtra por `userId`. Sem login, só o que está guardado neste aparelho com o link de acompanhamento.

## Fora (agora)

Recomendação por categoria, "vistas recentemente", ordem de categorias pelo histórico, atualização ao vivo do cartão no início (o acompanhamento já atualiza sozinho) e o lembrete de sacola (próxima parte).

## Anti-objetivos

- Deixar o início mais lento para quem não tem conta.
- Mostrar dado de uma conta para outra.
- Um bloco vazio ou com "carregando" para quem não tem pedidos.

## Abordagens

- **A (escolhida)**: com login, o servidor monta os dois blocos na mesma renderização do início. Sem login, um componente pequeno no navegador lê os pedidos do aparelho e consulta o status. A página chega pronta para quem tem conta, e quem não tem conta não paga nada a mais.
- **B**: tudo no navegador, por uma rota nova. Fica uma ida e volta a mais e a página pula quando os blocos chegam.
- **C**: um motor de recomendação (categorias, horário, frequência). Grande demais para o volume de pedidos de hoje.

## Decisões minhas

- Peça de novo antes dos banners patrocinados. Quem tem pedido quer repetir, e o banner desce uma posição. Se estiver errado, o patrocinador aparece um pouco mais abaixo só para quem já pediu.
- Janela de 24 horas para o pedido em andamento. Um pedido esquecido em "Pronto" há dias não deve ocupar o topo. Uma encomenda com prazo de dias some do início depois de 24 horas, mas continua em "Meus pedidos".
- A barra de etapas vira um componente compartilhado com "Meus pedidos", para as duas telas não divergirem.
