# Agenda automática

Continua o `2026-12-18-horario-marcado-design.md`. Aprovado na conversa de 28/12: primeiro a agenda,
depois a escola (cursos, turmas e mensalidade), que vai usar esta mesma agenda.

## Por que

Quem trabalha sozinha (unhas, cílios, barba) está com as mãos ocupadas. O horário marcado já evita dois
clientes na mesma hora, mas a dona ainda aceita cada pedido, responde quem quer trocar o dia, lembra os
clientes e recusa pedido em dia de folga. A agenda precisa andar sem ela.

## O que muda

**Dona (só com "Horário marcado" ligado):**
- **Confirmar sozinho** (desligado até ela ligar): horário livre marcado já entra confirmado.
- **Cliente pode remarcar e cancelar até** 2, 6, 12, 24 ou 48 horas antes, ou "só falando comigo"
  (o valor de quem não mexer). Ao ligar o confirmar sozinho, a tela sugere 12 horas.
- **Agenda** no painel: o dia com atendimentos e bloqueios, e **Bloquear horário** (folga, almoço,
  feriado, férias ou cliente que marcou por fora), com dia inteiro ou de/até, vários dias seguidos e, se
  houver, a profissional. Tirar o bloqueio libera na hora.
- No serviço: **"Quando o cliente costuma voltar?"** (sem aviso, 15, 20, 30, 45, 60 ou 90 dias).

**Cliente:**
- recebe "Horário confirmado" na hora, sem esperar;
- na tela do pedido, **Remarcar** e **Cancelar horário** enquanto estiver no prazo; depois do prazo a tela
  diz isso e mostra o WhatsApp da loja;
- lembrete na véspera e 2 horas antes; depois dos dias do serviço, "Hora de voltar?" com o link da loja.

## Regras

- **Confirma sozinho** quando: loja com a opção ligada, pedido com hora marcada, atendimento no local, nenhum
  item "sob orçamento", para pesar ou sob encomenda ("a partir de" confirma: o horário é certo, o valor não). O resto espera
  o aceite, como hoje. O pedido nasce ACCEPTED, com `acceptedAt`.
- **Limite:** até 5 horários futuros em aberto por WhatsApp (ou conta) em cada loja, para ninguém encher a agenda.
- **Remarcar/cancelar pelo cliente:** pedido NEW ou ACCEPTED, com hora marcada, faltando pelo menos o prazo da
  loja, sem Pix pago nem avisado (com pagamento, combina com a loja). Cancelar pedido NEW continua valendo
  sempre, como hoje. No máximo 3 remarcações por pedido.
- **Remarcar** confere tudo com a loja travada, como o pedido novo, sem contar o próprio horário. Loja que
  confirma sozinha: continua confirmado. Loja que confirma na mão: volta a esperar o aceite. O horário antigo
  fica livre na mesma transação. A profissional escolhida pode mudar. A duração é a do pedido.
- **Prazo mudado depois:** vale a configuração de agora; a tela e o servidor usam a mesma função.
- **Bloqueio** entra na mesma lista de horários ocupados: vitrine, envio e remarcação respeitam. Bloquear em
  cima de atendimento marcado é permitido, e a tela avisa quais são, com o WhatsApp de cada um. Nada é
  cancelado sozinho.
- **Lembretes** só de pedido ACCEPTED: véspera (24 h antes, se foi marcado com mais de 26 h) e 2 horas antes
  (se foi marcado com mais de 3 h). Cada um sai uma vez; remarcar zera os dois. Vão por notificação e, sem
  aparelho inscrito, por e-mail da conta. Pedido sem conta e sem aviso ligado: a dona vê o botão
  "Lembrar no WhatsApp" na Agenda (abre a conversa pronta; ela envia).
- **Hora de voltar:** só depois de pedido COMPLETED, uma vez, e nunca se a pessoa já tem pedido mais novo na loja.
  Vai por notificação aos aparelhos que ligaram o aviso daquele atendimento (a inscrição fica guardada até o
  lembrete, em vez de sair na conclusão). Para os outros, a dona vê "Hora de voltar" na Agenda, com a conversa do
  WhatsApp pronta; ela envia. Sem e-mail: seria propaganda.
- Loja que não ligar nada continua igual a hoje.

## Abordagens

1. **Estender o pedido com hora marcada (escolhida).** Aproveita a trava, os horários livres, a fila de
   lembretes, o Google Agenda e as telas.
2. Tabela de agendamentos separada do pedido. Mais flexível, mas dobraria preço, Pix, avaliação e fidelidade.
3. Robô no WhatsApp para confirmar e remarcar. Depende da conta da Meta, ainda bloqueada; pode vir depois.

## Não-objetivos

Cobrança de sinal, multa por falta, lista de espera, horário diferente por profissional, repetição semanal de
bloqueio (o almoço de todo dia já é o intervalo do horário de funcionamento) e cancelamento automático.

## Dados

- `Store.booking` ganha `auto: boolean` e `changeHours: 2|6|12|24|48|null` (sem os campos: false e null).
- `AgendaBlock`: loja, profissional (vazio = todas), `day`, `endDay`, `start`, `end` em minutos, `note`.
- `Order`: `slotMoves`, `slotDayRemindedAt`, `slotHourRemindedAt`, `returnRemindedAt`.
- `Product.returnDays`.

## Junto

A busca de ramo do cadastro reconhece "studio de unhas", "esmalteria" e nomes de escolas de idiomas.
