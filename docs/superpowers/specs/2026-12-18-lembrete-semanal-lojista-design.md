# Lembrete semanal do lojista (push)

## Por quê
O lojista abre o painel pouco. Toda segunda de manhã chega um aviso no celular com o que
aconteceu na loja na semana e **um** próximo passo concreto, para trazê-lo de volta ao
painel e manter a loja ativa (complementa o checklist "Sua loja pronta para vender" e o
funil do primeiro pedido).

## O que o lojista recebe
Um push por loja ativa, segunda-feira por volta das 9h40 (horário de Brasília):

- **Título:** `Sua semana na <Loja>`
- **Texto:** os números dos últimos 7 dias e o próximo passo. Exemplos:
  - `48 visitas, 6 contatos e 3 pedidos. Próximo passo: coloque foto em 5 produtos.`
  - `Nenhuma visita nesta semana. Próximo passo: divulgue sua loja (cartaz, status e link).`
- **Toque:** abre a tela do próximo passo (`href` do item do checklist) ou o painel.

Números:
- **visitas:** eventos `VIEW`;
- **contatos:** `WHATSAPP_CLICK` fora do envio do pedido (`refId ≠ "order"`) + `PHONE_CLICK`;
- **pedidos:** pedidos não cancelados criados na semana.

A semana é dos 7 dias locais completos antes do envio (segunda a domingo).

Próximo passo, nesta ordem:
1. o primeiro item que falta no checklist (mesma conta do painel);
2. checklist completo, com visitas e sem pedido: "crie ou renove um cupom de boas-vindas";
3. checklist completo, sem visitas: "divulgue o link no status";
4. teve pedido: "peça uma avaliação aos clientes" (aponta para o painel).

## Regras
- **Quem recebe:** lojas `ACTIVE`, não excluídas, cujo dono está ativo e tem aparelho com avisos
  ligados. Sem aparelho inscrito, nada é enviado: sem e-mail, para não virar spam.
- **Repetição:** um envio por loja por semana. A marca `Store.weeklyDigestAt` é gravada antes do
  envio. Uma segunda chamada do cron dentro de 6 dias não reenvia.
- **Formato do aviso:** é discreto (`quiet`, some como aviso comum) e usa uma tag própria por loja,
  para não esconder o aviso de pedido novo. Urgência normal, validade de 12 h.
- **Cron:** `/api/cron/lembrete-semanal`, protegido por `CRON_SECRET` (como os outros crons),
  agendado em `vercel.json` para `41 12 * * 1` (UTC).
- Erro numa loja não interrompe as outras. A rota devolve quantas lojas recebeu, quantas pulou e
  quantas falharam.

## Abordagens consideradas
- **Cron semanal da Vercel + push (escolhida):** usa o que já existe (`sendPushToUser`,
  `CRON_SECRET`, checklist). É barato e não depende de o lojista abrir o app.
- **E-mail semanal:** chega a quem não ligou os avisos, mas vira spam fácil e gasta a cota do
  Resend. Fica para depois, se o push não bastar.
- **Lembrete dentro do painel:** só funciona quando o lojista já abriu o painel, que é justamente o
  que queremos provocar.

## Fora do escopo
- Opção do lojista desligar só o lembrete (hoje ele desliga os avisos no aparelho).
- Comparação com a semana anterior e gráfico.
- Lembrete para lojas em análise ou recusadas.
