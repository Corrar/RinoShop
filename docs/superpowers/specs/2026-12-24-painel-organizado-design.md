# Painel do lojista organizado

**Pedido:** "Melhore o painel do lojista para ele gerenciar a loja, deixe mais organizado."

**Problemas medidos no celular (390 px):** a tela da loja era um formulário só, com 9.444 px
(11 telas); o Início repetia o menu em seis cartões e mostrava visitas, não os pedidos do dia;
o menu misturava vender, atrair clientes e configurar.

## O que muda

1. **Minha loja** (`/painel/loja`, antes "Como aparece"): lista de assuntos, cada um com o que vale
   hoje em uma linha. Tocar abre só aquele assunto (`?secao=horarios`).
   - O formulário continua um só: tudo fica montado, `hidden`, e o salvar manda tudo.
     Assim `updateStore`, o rascunho e o aviso de alterações não salvas não mudam.
   - A troca usa o histórico nativo: o Voltar do celular volta para a lista.
   - Endereços antigos (`#visual`, `#redes`, `?agenda=…#servico`) abrem o assunto certo.
   - Erro do servidor em outro assunto abre esse assunto. `noValidate`: o navegador não consegue
     apontar um campo escondido e travaria o salvar sem explicar.
   - "Presta serviços", "sob consulta" e "garagem" saíram de Entrega para "O que você vende".
   - Taxa por bairro: só os bairros com taxa, e um seletor para colocar outro.
2. **Início:** o cartão do dia (`day-card.tsx`, o único preto da tela) com vendas de hoje, a semana em
   barras, a fila de pedidos (cada número abre a coluna dele, `?aba=READY`) e a chave de receber pedidos;
   "Para resolver" (`lib/painel-attention.ts`); o próximo passo; atalhos e visitas da semana.
3. **Desempenho** (`/painel/desempenho`): os números que estavam no Início. `/painel?ver=…&periodo=…`
   redireciona para lá.
4. **Menu:** dia a dia (Início, Pedidos, Veículos, Produtos), Loja, Atrair clientes, Acompanhar.

## Visual

- Um destaque por tela: no Início, o cartão do dia; o vermelho cheio só marca pedido esperando.
- Cada linha mostra a própria coisa: a capa e o logo de verdade, os sete dias da semana.
- Horários: a semana inteira cabe na tela, e tocar em um dia abre os horários dele.
- A barra de salvar só aparece quando há o que salvar.
- "Tudo em dia" só com a loja no ar, sem passo pendente e sem pedido esperando.

## Regras

- App da Play Store: nada de pagamento pendente nem convite para anunciar (`painel-app-mode.ts`).
- "Hoje" é no relógio da cidade da loja, só pedidos do app, sem cancelados.
- "Esgotados" conta só o que acabou no estoque ou tem cliente esperando, não o que a loja tirou do ar.
- As regras puras ficam em `lib/store-sections.ts` e `lib/painel-attention.ts`, com testes.
