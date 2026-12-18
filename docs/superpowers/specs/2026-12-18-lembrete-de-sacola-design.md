# Lembrete de sacola — desenho

Terceira parte da frente "endereços na conta + início personalizado + lembrete de sacola". Bruno autorizou seguir sozinho até o merge. Tamanho: mudança média (uma tabela, uma ação, uma rotina diária e um cartão no início).

## Por quê

Muita gente monta a sacola e sai sem pedir: a comida não era para agora, o dinheiro acabou ou a pessoa se distraiu. Hoje a sacola fica guardada só no aparelho (localStorage, uma por loja, `rinoshop:cart:<storeId>` e `rinoshop:cart:active`). Fora da página da loja, nada lembra que ela existe, e o servidor nem sabe dela. O iFood avisa no dia seguinte e mostra a sacola no topo. Com isso, a pessoa volta e a loja vende.

## O que o cliente vê

1. **Cartão no início, para todo mundo** (com ou sem login, com ou sem permissão de aviso):
   - Aparece quando o aparelho tem uma sacola ativa com itens.
   - Mostra "Sua sacola na **Burguer do Zé** está esperando", a quantidade de itens ("3 itens") e o botão **Continuar**, que abre a loja. A sacola já está lá porque mora no aparelho.
   - Fica junto do bloco "Pedido em andamento", logo abaixo das pílulas de atalho.
   - Tem um "x" que esconde o cartão até a sacola mudar de novo. O cartão some sem apagar a sacola.
2. **Notificação no dia seguinte**, só nos aparelhos que já deram permissão de aviso (quem tocou em "avisar" num pedido, ou um lojista no celular dele):
   - Título "Sua sacola ficou esperando". Texto "Você deixou 3 itens na sacola da Burguer do Zé. É só continuar de onde parou." Um toque abre a loja.
   - Farmácias (categoria `farmacias`): o texto não diz o nome da loja ("Você deixou 3 itens na sacola. É só continuar de onde parou."), porque a tela bloqueada é vista por outras pessoas.

## Regras

- **O que o servidor guarda:** o endereço de push do aparelho (endpoint e chaves), a loja, a quantidade de itens, quando a sacola mudou (`cartAt`, hora do servidor) e quando o último lembrete saiu (`remindedAt`). Nada de nome de produto, nome da pessoa, telefone ou conta.
- **Quando o aparelho avisa o servidor:**
  - Só se a permissão de notificação já estiver concedida e o service worker já tiver uma inscrição.
  - O app nunca pede permissão por causa da sacola.
  - Só quando muda a assinatura da sacola, isto é, a loja ou a quantidade de itens. Abrir a sacola sem mexer não conta.
  - A sacola esvaziada, inclusive depois do pedido enviado, é avisada como 0 itens.
- **Quando o lembrete sai:** uma rotina diária às 10h41 de Brasília (13:41 UTC), antes do almoço.
  - A sacola tem itens e ficou parada entre 12 e 72 horas.
  - A loja continua ativa e não foi apagada.
  - Nenhum lembrete saiu para esse aparelho nos últimos 7 dias.
  - A sacola mudou depois do último lembrete. Assim, a mesma sacola nunca é lembrada duas vezes.
- **Faxina:**
  - O registro de um aparelho que o serviço de push recusa (404/410) é apagado.
  - Registros sem mudança há 30 dias são apagados na própria rotina.
  - Quando a loja é apagada do banco, os registros dela vão junto.
- **Abuso:**
  - A ação que grava aceita no máximo 30 chamadas a cada 10 minutos por IP.
  - Só aceita endereço de push de serviço conhecido (`isPushEndpoint`).
  - Só aceita loja que exista e esteja ativa quando a sacola tem itens.
  - Um aparelho tem um registro só, porque só existe uma sacola ativa por vez.

## Fora (agora)

Lembrete por e-mail; pedir permissão de aviso na sacola; mais de um lembrete por sacola; sacola guardada na conta (sincronizada entre aparelhos); horário do lembrete por loja ou por cliente.

## Anti-objetivos

- Notificação insistente: mais de uma por semana, ou para uma sacola que já virou pedido.
- Dado pessoal ou da compra no servidor ou na tela bloqueada.
- Pedido de permissão que a pessoa não pediu.
- Deixar a loja ou o início mais lentos: o aviso ao servidor sai depois, sem travar a tela.

## Abordagens

- **A (escolhida):** cartão no início para todos e notificação para quem já permitiu. O aparelho manda só o resumo da sacola por uma ação do servidor, e uma rotina diária envia. Alcança todo mundo que volta ao app, e a notificação vai só a quem já aceitou avisos.
- **B:** só o cartão no início. Não precisa de servidor, mas não traz de volta quem não abre o app.
- **C:** guardar a sacola inteira na conta e lembrar por e-mail. Só vale para quem tem login, guarda dado de compra e é um projeto bem maior (a sacola entre aparelhos).

## Decisões minhas

- **Horário das 10h41:** um único horário diário, antes do almoço. Uma sacola de comida esquecida tem mais chance de virar pedido nessa hora. Se estiver errado, quem monta sacola à noite para outras lojas é lembrado de manhã, o que também serve.
- **Janela de 12 a 72 horas:** é o "dia seguinte" com folga para a rotina diária. Depois de 3 dias, a vontade passou e o lembrete vira incômodo.
- **No máximo 1 lembrete a cada 7 dias por aparelho**, mesmo que a pessoa monte várias sacolas.
- **Farmácia sem nome da loja na notificação:** a tela bloqueada é pública. No cartão do início, o nome aparece, porque o aparelho está aberto.
- **Gravação por ação do servidor**, e não por rota de API, porque a ação já traz a checagem de origem do Next. É a mesma escolha de "avisar neste celular" no pedido.
- **A sincronização fica num componente global do site**, e não dentro da sacola de cada loja. Assim, ela pega a sacola esvaziada depois do pedido e as mudanças vindas de outra aba.
