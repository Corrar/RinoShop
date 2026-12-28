# Aulas que se organizam sozinhas (escola)

Continua `2026-12-28-escola-cursos-design.md` (nada publicado ainda, então as regras de lá que mudam aqui valem as daqui).

**Pedido:** a escola dá um pacote de aulas experimentais (ex.: 6) e quer gerenciar isso. Há aulas que não estão na
agenda do app, e marcar em cima delas dá conflito. Então, conforme o caso, o aluno diz os horários que pode e o professor
combina, ou o próprio aluno marca. O dono limita aulas por semana, intervalo e máximo por dia. O mais automático possível.

## 1. Pacote de aulas experimentais

- Por curso: quantidade de aulas grátis **por aluno** (1 a 12) e prazo para usar (7, 15, 30, 60 dias ou sem prazo), contado
  da primeira aula. Uma vez por pessoa por curso.
- Cada aula é um `CourseLesson` ligado à matrícula de experiência (`kind TRIAL`), igual às do pacote pago. Uma aula só é um
  pacote de 1: um caminho único, sem código duplo.
- O aluno vê "2 de 6 aulas feitas", as próximas e o que falta marcar.
- Falta: a escola escolhe se conta (padrão) ou devolve. Desmarcada no prazo devolve.

## 2. Quem marca (por curso)

| Modo | Para quem | Como anda |
|---|---|---|
| **O aluno marca** | agenda do app completa | o app monta as aulas nos horários livres; entra confirmada se "confirmar sozinho" está ligado |
| **O aluno diz quando pode** (padrão) | há aulas fora do app | o aluno marca os dias e horas em que pode; o app monta uma sugestão inteira; o professor confirma, troca ou chama |

- No modo "o aluno marca", quem não acha horário usa "Nenhum horário serve" e cai no segundo jeito.
- No segundo modo nada é marcado sem a escola confirmar, mesmo com "confirmar sozinho" ligado: a agenda pode estar
  incompleta. O pedido **não** ocupa horário enquanto espera.
- Disponibilidade: grade semanal (dia x manhã/tarde/noite, com ajuste fino de hora), quantas por semana e recado.
  Guardada como faixas `{ day: 0-6, start, end }` em minutos no relógio da loja; no máximo 21.
- O professor abre o pedido com a sugestão pronta ("6 aulas: ter e qui, 19:00"), o motivo de cada data que não coube, e:
  **Confirmar as 6**, trocar uma a uma, **Mandar opções** (o aluno escolhe entre até 5 horários) ou WhatsApp com o texto pronto.
- Cada troca feita pela escola avisa o aluno. Aula sugerida que virou ocupada no meio do caminho é recusada e refeita.

## 3. Horários ocupados fora do app

- **Ocupado toda semana:** a escola cadastra aulas e compromissos fixos (dia da semana, das/às, professor ou escola toda,
  até quando). Ocupam a agenda como um bloqueio que se repete. Entram em `busyBlocks`, então valem para tudo.
- **Turmas ocupam o professor:** turma com professor cadastrado na agenda tira esses horários dele, respeitando o começo.
- Bloqueio ou horário fixo em cima de aula marcada mostra os conflitos e oferece um novo horário para cada um. Nada é
  desmarcado sozinho.
- Ao ligar "O aluno marca", uma conferência curta: "Suas aulas de fora do app estão na agenda?", com atalho para cadastrar.

## 4. Limites do dono (por escola; valem para experimental e pacote)

Aulas do mesmo aluno por semana e por dia; dias de descanso entre as aulas do aluno (0 a 6); minutos livres entre uma aula
e outra do professor (0 a 60); máximo de aulas por dia por professor; máximo de aulas experimentais por semana na escola;
antecedência mínima (horas); até quantos dias à frente. Tudo opcional, com padrões prontos (2 por semana, 1 por dia,
antecedência de 12 h, 30 dias) e uma frase que resume. Semana começa na segunda, no relógio da loja.

Conferidos no servidor, com a loja travada, em **todo** caminho em que o aluno marca. A escola, confirmando à mão, pode passar
do limite: vê o aviso e decide; sobreposição do mesmo professor nunca passa. As aulas de turma não contam nesses limites.

## 5. Montar sozinho

`planLessons` (puro, sem sorteio): recebe quantidade, preferências, limites, ocupados e fuso, e devolve as aulas e o motivo do que
não coube. Prefere o mesmo dia da semana, hora e professor; espalha pela semana; começa cedo dentro do prazo. A mesma função
serve para o aluno ("Montar minhas aulas", com troca de cada uma) e para o professor. Marcar várias é tudo ou nada.

## 6. Piloto automático da escola

Cada um com chave própria:

- **Lembretes de aula** para o aluno: véspera e 2 h antes (ligado).
- **Aula encerrada sozinha** no dia seguinte: vira dada se ninguém marcou falta (ligado).
- **Fila anda sozinha:** abriu vaga, o primeiro da espera recebe a vaga guardada por 24, 48 (padrão) ou 72 h e toca em "Quero a
  vaga"; passou o prazo, vai para o próximo. Vaga guardada conta como ocupada: ninguém passa na frente (ligado).
- **Depois das experimentais:** na última aula, o aluno recebe o convite para a matrícula com as turmas que têm vaga; a escola
  vê "Terminaram as experimentais", com mensagem pronta (ligado).
- **Pedido parado:** a escola é lembrada depois de 24 h; o aluno vê que ela foi lembrada (ligado, sem chave).
- **Mudou o horário da turma:** ao salvar, o app avisa os alunos dela e dá à escola a lista de quem não tem aviso ligado,
  com WhatsApp pronto. Painel agrupa pela turma, não pelo texto antigo (sem chave).

Cada aviso sai uma vez só (marca no banco antes de enviar). Sem rota nova de função nem cron novo: usa a fila e as passadas
diárias que existem.

## Dados

Migração nova, só acrescenta. Regras da escola em `Store.lessonRules` (JSON validado); por curso, dentro de `Product.course`;
disponibilidade, total de aulas, prazo e opções enviadas em `Enrollment`; marcas de lembrete em `CourseLesson`; horários fixos em
tabela própria (`AgendaWeekly`); vaga guardada em `Enrollment`. Disponibilidade é dado pessoal: some com a matrícula, e é
apagada quando o pedido é recusado, cancelado ou termina.

## Abordagens

1. **Regras claras no servidor, com um montador próprio (escolhida).** Resultado previsível, explicável e sem custo por uso.
2. IA escolhendo horários. Custa por pedido, erra conta de agenda e não explica o motivo.
3. Ler a agenda do Google da escola. Pede uma permissão nova que o Google precisa aprovar; fica para depois.

## Não-objetivos

Cobrar, chamada e notas, reposição de aula de turma, aula on-line com link, tela para o professor com login próprio (já existe a
equipe), e mudar as regras da agenda dos outros serviços.
