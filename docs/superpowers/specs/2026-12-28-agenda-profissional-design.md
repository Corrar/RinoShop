# Agenda profissional

Continua o `2026-12-28-agenda-automatica-design.md`, que segue valendo inteiro (confirmar sozinho desligado de início,
prazo para mudar, até 3 remarcações, bloqueio nunca cancela ninguém). Pedido do dono: agenda de calendário de verdade
para quem marca e para quem atende. Aqui mudam as telas, não as regras. Sem mudança de banco.

## Comum às três telas

- **Relógio da loja.** Dias em texto `AAAA-MM-DD` e horas em minutos. "Hoje" vem de `slotDay`/`minutesNow` com o fuso
  da loja. Em Minha agenda cada item usa o fuso da loja dele.
- **Semana** começa no domingo. **Títulos** saem de `calendar-grid.ts`, não do idioma do aparelho.
- **Cor** (`agenda-colors.ts`): 8 tons, cada um com ponto (`--ag`), fundo (`--ag-soft`) e texto (`--ag-ink`), claros e
  escuros. Profissional: pelo id, igual na sacola e no painel. Loja: tom mais próximo da marca. A cor nunca vai sozinha:
  nome escrito ou no `aria-label`.
- **Situações do bloco:** confirmado = fundo na cor; esperando = borda tracejada e "?"; agora = contorno; concluído e
  faltou = cinza com "✓"; bloqueio = listras e cadeado; compromisso anotado (bloqueio com nome, de umas horas de um dia
  só) = listras na cor de quem atende, ao lado de quem está marcado. Com equipe, quem está sem profissional fica grafite.
- **Medidas:** cartão `SURFACE` (raio 28), 16 px de borda na tela, célula do dia com 48 px de altura, botões de 36 px com
  toque de 44 (`hit`/`hit-y`), hora = 64 px, letra mínima 11 px, campo de texto 16 px.
- **Gestos:** deslizar para o lado troca mês, semana ou os 3 dias. Tudo que o gesto faz tem botão. Com "reduzir
  movimento", nada desliza.
- **Teclado:** no mês, setas (dia e semana), Home/End, PageUp/PageDown (mês; com Shift, ano), Enter escolhe. Na linha do
  tempo, Tab passa pelos blocos e vãos livres.
- **Carregando:** o que já está na tela fica, a 50%, com `aria-busy`. Primeira carga: esqueleto do mesmo tamanho.
- **Erro:** "Não deu para buscar os horários agora." e **Tentar de novo**. O que a pessoa escolheu não se perde.

## A. Marcar e remarcar

Ordem: quem, dia, hora, resumo.

1. **Quem** (só com profissionais): fileira que rola, "Sem preferência" primeiro. Avatar de 32 px com a inicial, na cor da
   pessoa, e o nome. Escolhida: fundo `ink`. Trocar a pessoa mantém o dia, se ele tiver vaga; a hora é escolhida de novo.
2. **Primeiro horário livre**: pílula com raio, "Hoje, 14:30". Um toque escolhe dia e hora. Some quando já é o escolhido.
3. **Calendário**: abre no mês. Depois do toque no dia, recolhe para a semana e os horários sobem. O título
   ("Dezembro de 2026" e a seta) abre de novo. Dia com vaga: número forte e ponto verde. Sem vaga, passado ou fora dos 14
   dias: apagado e sem ponto ("sem horário livre" no leitor de tela). As setas param no primeiro e no último mês com dia.
4. **Horários**: Manhã, Tarde e Noite, 4 por linha a 420 px, 3 por linha abaixo de 360, 6 a partir de 640; 40 px de
   altura, vão de 8. Parte vazia não aparece.
5. **Resumo**: "Qua, 30/12 · 11:00 às 12:00 · com Ana". Na sacola, acima da regra da loja; em Remarcar, na barra de vidro
   do pé, com "De" e "Para".

Estados: buscando (esqueleto do mês e 8 pastilhas); sem vaga no dia ("Sem horário livre nesse dia."); sem vaga nenhuma
(textos de hoje e WhatsApp da loja); a pessoa sem vaga ("Bia não tem horário livre nos próximos dias. Ver com qualquer
pessoa."); horário que acabou de sair (aviso, lista nova, dia mantido). 360 px: célula de 42 px de largura.
Computador: calendário à esquerda (320 px) e horários à direita quando a folha tiver 640 px ou mais; senão, uma coluna.
A lista de "pedido agendado" (loja fechada) usa o mesmo calendário, sem profissional.

## B. Minha agenda (`/agenda`)

Entradas: Meus pedidos (linha "Minha agenda" com o próximo horário), Perfil e "Horário confirmado" na sacola.

- **Próximo**, em destaque: folhinha com o dia, "Amanhã, 11:00 às 12:00", loja, serviço e profissional. Botões **Ver** e
  **Pôr na minha agenda**. Dentro de 2 horas, "em 45 min".
- **Mês | Semana | Lista** (`GlassTabs`, `fill` no celular). A escolha fica no endereço (`?ver=semana`, `?ver=lista`).
  - *Mês*: etiquetas na cor da loja com a hora (no computador, a hora e a loja), até 2 e "mais N". Tracejado = a confirmar;
    cinza = já passou. Embaixo, a lista do dia tocado. Dia vazio: "Nada marcado neste dia."
  - *Semana*: linha do tempo, 3 dias no celular e 7 no computador, com o bloco do tamanho da duração. Abre em hoje, ou no
    dia do próximo horário quando ele está longe. O bloco abre o pedido; o alto do dia, a lista dele. Só com período
    ("Tarde"), a etiqueta fica no alto do dia.
  - *Lista*: "Hoje", "Amanhã", "Quarta, 30 de dezembro"... Só dias com horário. **Já passaram** fica recolhido no fim.
- **Linha**: hora e duração à esquerda, barra na cor da loja, loja, serviço e "com Ana", situação quando não é
  "Confirmado". O toque abre o pedido. Passado: **Marcar de novo**, que abre a loja no serviço.
- **Pôr na minha agenda**: folha com **Google Agenda** (link pronto) e **iPhone, Outlook e outros** (arquivo `.ics`).
  Avisa: "Se remarcar, ponha de novo." Título "Manicure · Studio Exemplo". O link do evento não leva a chave do pedido.
- Pedido só com período ("à tarde") entra na lista do dia, sem hora. Cancelado não entra.
- **Sem conta**: os pedidos guardados no aparelho, pelas mesmas regras de "Meus pedidos", e o convite para entrar.
- **Vazio**: "Sua agenda está livre." e **Ver serviços perto de você**.

360 px: a folhinha some e o texto ocupa a largura. Computador: mês, semana ou lista à esquerda (parado) e, à direita (330 px),
o próximo horário e os seguintes.

## C. Agenda da dona (`/painel/agenda`)

Alto: título do período, setas, **Hoje**, **+ Novo**. Abaixo, **Dia | Semana | Mês | Lista** (`GlassTabs`, `fill` no
celular, na linha do **+ Novo**; **Hoje** fica junto das setas) e, com equipe, o filtro de profissional. Endereço: `?ver=dia|semana|mes|lista&dia=AAAA-MM-DD&quem=id`. O
endereço antigo (`?dia=`) abre o Dia.

- **Dia**: linha do tempo com 46 px de horas e uma coluna por profissional que atende no dia (88 px no mínimo; com mais de
  3, rola para o lado, com as horas paradas). Uma pessoa: coluna única. Altura `calc(100dvh - 300px)`, nunca menos de
  420 px. Abre com o agora a um terço da tela. No alto, a faixa da semana (`MonthGrid` recolhido, que abre no mês).
- **Semana**: 3 dias no celular, 7 a partir de 1024 px (domingo a sábado). Toque no dia abre o Dia. A cor é da
  profissional. Dia fechado: fundo cinza e "Fechado" ou "Folga".
- **Mês**: células de 72 px com a contagem e até 2 etiquetas com o primeiro nome; no computador, 116 px e 3 etiquetas com
  hora, e "mais 4". Toque abre o Dia.
- **Lista**: os cartões de hoje (atendimentos com **Lembrar no WhatsApp**), por dia, do escolhido em diante.
- **Toque no bloco**: folha com nome, serviço, hora, situação, **Lembrar no WhatsApp** (quando cabe) e **Abrir pedido**.
  No bloqueio: motivo, período e **Liberar**, com a mesma pergunta de hoje quando ele é maior do que parece. No
  compromisso: **Mudar** (grava o novo e só depois tira o antigo) e **Apagar**.
- **Toque no vão livre** (ou **+ Novo**): folha **Novo compromisso** com título ("Ex.: Joana, unha em gel"), início,
  duração (30 min, 1h, 1h30, 2h ou outra) e quem. Grava um **bloqueio** com esse nome: tira o horário da vitrine, não
  cria pedido, não manda aviso. Título vazio vira "Bloqueado". Se já tem alguém na hora, a folha diz quem. O rascunho aparece na linha do tempo. **Desfazer** no aviso.
- **Continua tudo**: fechar e abrir o dia, férias ou vários dias, folgas marcadas, hora de voltar, conflito com o
  WhatsApp de cada pessoa, desfazer, aulas. Ficam abaixo do calendário (à direita no computador, coluna de 360 px).

Estados: dia sem ninguém (linha do tempo vazia e "Toque num horário livre para anotar um compromisso."); loja fechada
("A loja não abre neste dia."); passado (só leitura: sem vão livre); atendimento fora do funcionamento aparece, a janela
de horas cresce. Horário marcado desligado: a tela de hoje.

## Fora daqui

Arrastar o bloco para outra hora (remarcar é do cliente ou por conversa), repetir compromisso toda semana, ligação de mão
dupla com outras agendas: são regras novas, para decidir depois.
