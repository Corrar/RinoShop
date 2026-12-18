# Lembrete semanal do lojista (push)

## Por quê
O lojista abre o painel pouco. Toda segunda de manhã chega um aviso no celular com o que
aconteceu na loja na semana e **um** próximo passo concreto, para trazê-lo de volta ao
painel e manter a loja ativa (complementa o checklist "Sua loja pronta para vender" e o
funil do primeiro pedido).

## O que o lojista recebe
Um push por loja ativa, segunda-feira por volta das 9h40 (horário de Brasília):

- **Título:** `Sua semana · <Loja>` (sem artigo antes do nome: "na Mercado São José" soaria errado)
- **Texto:** os números dos últimos 7 dias e o próximo passo. Exemplos:
  - `48 visitas, 6 contatos e 3 pedidos. Próximo passo: coloque foto em 5 produtos.`
  - `Nenhuma visita na semana passada. Próximo passo: divulgue sua loja.`
- **Toque:** abre a tela do próximo passo.

Números:
- **visitas:** eventos `VIEW`;
- **contatos:** `WHATSAPP_CLICK` fora do envio do pedido (`refId ≠ "order"`) + `PHONE_CLICK`;
- **pedidos:** pedidos não cancelados criados na semana.

A semana é dos 7 dias locais completos antes do envio (segunda a domingo).

Próximo passo, nesta ordem:
1. o primeiro item que falta no checklist (mesma conta do painel), com o link dele;
2. checklist completo e teve pedido: "ative o cartão fidelidade para o cliente voltar"
   (`/painel/fidelidade`) ou, com fidelidade ligada, "veja o que os clientes acharam" (`/painel/avaliacoes`);
3. checklist completo, com visitas e sem pedido: "divulgue seu cupom no status do WhatsApp" (`/painel/divulgar`);
4. checklist completo, sem visitas: "poste o link da loja no status do WhatsApp" (`/painel/divulgar`).

## Regras
- **Quem recebe:** lojas `ACTIVE`, não excluídas, cujo dono está ativo e tem aparelho com avisos
  ligados. Sem aparelho inscrito, nada é enviado: sem e-mail, para não virar spam. Se todos os
  aparelhos tiverem vencido, a loja conta como pulada e as inscrições vencidas são apagadas.
- **Repetição:** um envio por loja por semana. A marca `Store.weeklyDigestAt` é gravada antes do
  envio; a loja que já tem marca a partir da meia-noite do dia não recebe de novo. Se nada chegou
  por erro (serviço de push fora do ar, rede, banco), a marca é desfeita para a rodada seguinte
  tentar. Se o aviso chegou e o erro veio depois, a marca fica (não manda duas vezes).
- **Formato do aviso:** é discreto (`quiet`, some como aviso comum; `calm`, vibra pouco e não toca
  de novo) e usa uma tag própria por loja, para não esconder o aviso de pedido novo. Urgência normal,
  validade de 12 h. Cada envio espera no máximo 10 s pelo serviço de push.
- **Cron:** `/api/cron/lembrete-semanal`, protegido por `CRON_SECRET` (como os outros crons),
  agendado em `vercel.json` para `41 12 * * 1` e, como segunda rodada para o que falhou ou não coube
  no tempo, `11 14 * * 1` (UTC). Cada rodada para de pegar lojas perto do limite de tempo da função.
- Erro numa loja não interrompe as outras. A rota devolve quantas lojas recebeu, quantas pulou,
  quantas falharam e quantas ficaram para a próxima rodada.

## Abordagens consideradas
- **Cron semanal da Vercel + push (escolhida):** usa o que já existe (`sendPushToUser`,
  `CRON_SECRET`, checklist). É barato e não depende de o lojista abrir o app.
- **E-mail semanal:** chega a quem não ligou os avisos, mas vira spam fácil e gasta a cota do
  Resend. Fica para depois, se o push não bastar.
- **Lembrete dentro do painel:** só funciona quando o lojista já abriu o painel, que é justamente o
  que queremos provocar.

## Fora do escopo
- Dono com mais de uma loja ativa recebe um aviso por loja, mas o painel abre a loja mais antiga.
- Opção do lojista desligar só o lembrete (hoje ele desliga os avisos no aparelho).
- Comparação com a semana anterior e gráfico.
- Lembrete para lojas em análise ou recusadas.
