# Horário marcado

Parte 2 da "vitrine completa para todo tipo de comerciante". Bruno pediu agenda de verdade para quem
atende com hora marcada (cabeleireiro, barbearia, manicure, estética, pet shop, clínica) e deixou as
decisões comigo ("de forma autônoma sem precisar de confirmação").

## Por que

Hoje a loja de serviço só tem a agenda por período: o lojista diz quantos atendimentos cabem de manhã,
de tarde e de noite, e o cliente escolhe "sábado, de manhã". Para quem trabalha com hora marcada isso
não basta: o cliente quer saber se dá às 9h30, e o lojista quer que o Vitraa não deixe duas pessoas
marcarem o mesmo horário com a mesma profissional. Sem isso o salão continua marcando tudo pelo
WhatsApp, e a vitrine vira só um cardápio.

## O que muda para cada um

**Lojista (painel, "Sua loja" → Serviços → Agenda):**
- escolhe o jeito de marcar: **Por período** (o que já existe) ou **Horário marcado** (novo);
- no horário marcado:
  - **intervalo entre horários**: 15, 30 (padrão) ou 60 minutos;
  - **profissionais** (opcional, até 10): nome e dias da semana em que atende. Sem nenhum nome, a loja
    vale como uma pessoa só;
  - os horários saem do **horário de funcionamento** da loja (já cadastrado, com intervalos, ex.:
    08:00–12:00 e 14:00–18:00). Sem horário de funcionamento, o painel avisa e não deixa ligar.
- no pedido (quadro e detalhe), em vez de "Prefere sábado, de manhã": **"Sábado, 19/12, às 09:30 ·
  com Ana · 1h"**.
- o Google Agenda e o link .ics passam a ter o horário exato (início e fim pela duração).

**Cliente (sacola):**
- se a loja tem profissionais: escolhe **"Sem preferência"** (padrão) ou um nome;
- escolhe o dia (os mesmos 14 dias de hoje) e um **horário livre**, em botões ("09:00 · 09:30 ·
  10:30…"). Horário ocupado não aparece; dia sem nenhum horário aparece apagado;
- a duração vem dos serviços na sacola (soma de `durationMin` × quantidade). **Só item com duração
  ocupa a agenda**: ração, xampu e outros produtos sem duração não pedem horário;
- com horário marcado ligado e pelo menos um item com duração, escolher horário é obrigatório. Sacola
  sem nenhum item com duração segue como hoje, sem horário.
- **loja fechada agora:** um pedido com horário marcado válido passa mesmo fora do horário de
  funcionamento (como a encomenda já passa). Sem isso ninguém marcaria às 21h o horário das 9h30 do
  dia seguinte. A pausa "Recebendo pedidos" continua bloqueando tudo.

**Depois do envio:** o horário fica preso para aquele pedido até ele ser recusado ou cancelado. A loja
continua aceitando ou recusando como hoje; aceitar confirma o horário.

## Regras

- **Horário livre** = o atendimento inteiro `[início, início + duração)` cabe num intervalo do horário
  de funcionamento daquele dia da semana, começa num múltiplo do intervalo contado a partir do começo
  do intervalo de funcionamento, começa pelo menos **30 minutos** depois de agora, e não se sobrepõe a
  outro pedido não cancelado com o mesmo profissional.
- **Sem profissionais cadastrados:** a loja atende um por vez (capacidade 1). Não há "atendimentos ao
  mesmo tempo" nesta versão (ver não-objetivos).
- **Com profissionais:**
  - escolhido um nome, o horário precisa estar livre para aquela pessoa e ela precisa atender naquele
    dia da semana;
  - "Sem preferência": o horário vale se **alguma** profissional estiver livre; o servidor escolhe a
    primeira livre na ordem do cadastro e grava o nome no pedido.
- **Conferência no servidor:** o envio do pedido refaz a conta dentro da transação, com a loja travada
  (`SELECT … FOR UPDATE` que o checkout já faz). Se o horário acabou de ser pego: "Esse horário acabou
  de ser marcado. Escolha outro." O seletor recarrega.
- **Pedido grava:** `preferredSlot = "AAAA-MM-DD|HH:MM"`, `slotMinutes` (duração), `professionalId` e
  `professionalName` (cópia do nome, para o histórico não mudar se a profissional sair).
- **Mudança de configuração:** pedidos já feitos continuam valendo do jeito que foram gravados.
  - pedido com hora e **sem profissional** (feito antes de a loja cadastrar nomes) ocupa aquele horário
    para **todas** as profissionais: na dúvida, não deixa marcar em cima;
  - pedido antigo **por período** (sem hora) não ocupa horário nenhum. Ao ligar o horário marcado com
    pedidos por período nos próximos dias, o painel avisa quantos são, para o lojista combinar com
    esses clientes;
  - voltar de "horário marcado" para "por período": pedido com hora conta no período em que cai
    (antes das 12h manhã, antes das 18h tarde, depois noite) e na vaga de "qualquer horário" do dia.
- **Profissional removida:** pedidos já feitos mantêm o nome gravado; novos não podem escolhê-la.
- **Fuso:** tudo no fuso das lojas (`America/Sao_Paulo`), como o resto do app.

## Abordagens consideradas

1. **Estender o que existe (escolhida).** Uma configuração nova da loja (`booking`, JSON), três campos
   novos no pedido, e o mesmo caminho de checkout, trava e seletor da sacola. O formato do
   `preferredSlot` ganha a variante com hora. Custo baixo e reaproveita a trava, o Google Agenda e as
   telas atuais.
2. **Tabela de agendamentos separada com profissionais e escalas individuais** (estilo Trinks/Booksy).
   Mais poderosa (escala por pessoa, folgas, bloqueios), mas é um produto à parte, com telas novas no
   painel. Grande demais para o tamanho das lojas de hoje (1 a 3 pessoas).
3. **Só trocar o texto "período" por "hora preferida", sem checar conflito.** Barato, mas não resolve o
   pedido do Bruno: dois clientes marcariam o mesmo horário.

## Não-objetivos (agora)

- escala diferente por profissional (cada uma com seu próprio horário); nesta versão a profissional
  segue o horário da loja e só escolhe os dias da semana;
- bloquear feriado, folga ou um horário avulso; o lojista recusa o pedido;
- várias cadeiras sem nomes (capacidade > 1 sem profissionais);
- remarcar pelo app (o cliente fala com a loja no WhatsApp, como hoje);
- lembrete automático antes do horário;
- duração diferente por resposta de pergunta (ex.: porte do cachorro). Fica para a Parte 3 (Pet).

## Antiobjetivos

- o cliente marcar um horário que o lojista não tem como atender: fora do funcionamento, num dia em que
  a profissional não trabalha, ou em cima de outro cliente;
- quebrar a agenda por período das lojas que já usam;
- o seletor de horário pesar na sacola de quem não presta serviço.

## Onde mexe (orientação para quem vai construir)

- `src/lib/preferred-slot.ts`: o formato com hora (`parseSlot`, `cleanSlot`, `slotText`), sem quebrar
  o formato com período.
- módulo novo, puro e com testes: gerar os horários livres de um dia (horário de funcionamento,
  intervalo, duração, pedidos existentes, profissionais, agora).
- `Store.booking` (JSON) e `Order.slotMinutes`, `Order.professionalId`, `Order.professionalName`
  (migração nova, depois de `20270107000100_portfolio`).
- `src/lib/orders.ts`: validação dentro da transação, depois da trava da loja.
- `src/app/api/loja/[slug]/agenda/route.ts`: no modo horário marcado, devolve os horários livres por
  dia para a duração e a profissional pedidas (`?min=&pro=`).
- `src/components/site/cart/cart-sheet.tsx`: seletor de profissional e de horário.
- `src/components/painel/agenda-editor.tsx` / `store-form.tsx` e a ação que salva a loja: modo,
  intervalo e profissionais.
- quadro e detalhe do pedido, impressão, página do pedido do cliente, `calendar-feed` e Google Agenda:
  texto e horário exato.

## Deixado para quem constrói

- o visual dos botões de horário e do editor de profissionais, no padrão atual do painel e da sacola;
- os ids das profissionais (curtos, gerados no painel);
- textos de ajuda, no tom atual.
