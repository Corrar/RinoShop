# Agenda automática e escola: plano

**Specs:** `docs/superpowers/specs/2026-12-28-agenda-automatica-design.md` e `2026-12-28-escola-cursos-design.md`.
Dois grupos em paralelo sobre a mesma base (banco, `booking`, `busyBlocks`, `slot-change`, `course`).

## Base (pronta)

- Migração `20270207000100_agenda_e_cursos` (só acrescenta).
- `src/lib/booking.ts`: `Booking.auto`, `Booking.changeHours`, `CHANGE_HOURS`, `SUGGESTED_CHANGE_HOURS`.
- `src/lib/booking-server.ts`: `busyBlocks(tx, storeId, now?, tz?, except?)` já soma pedidos, bloqueios, aulas
  experimentais e aulas do pacote.
- `src/lib/slot-change.ts` e `src/lib/course.ts` (puros, com testes).

## Grupo agenda

1. **Servidor:** confirmar sozinho em `createAppOrder`; `moveSlot`, cancelamento pelo cliente no prazo;
   `agenda-blocks.ts`; lembretes na fila; "hora de voltar".
2. **Painel:** `/painel/agenda`, opções no `BookingEditor`, `returnDays` no produto, menu.
3. **Cliente:** remarcar e cancelar na tela do pedido; textos de "confirmado" na sacola e no acompanhamento.
4. **Busca de ramo** no cadastro.

## Grupo escola

1. **Servidor:** `enrollments.ts` (pedir, responder, espera, aulas), avisos, recusa na sacola, exclusão de conta.
2. **Painel:** "Por mês (curso)" no produto, turmas, aba Matrículas.
3. **Cliente:** curso na vitrine, matrícula e experimental, `/matricula/[id]` com as aulas do pacote.

## Fechamento

Juntar os dois, revisão independente, testes inteiros, telas para aprovação, publicar.

## Adiantado em paralelo (leia antes de começar uma tela)

Reforço trabalhando nesta mesma pasta ao mesmo tempo que o servidor. Quem fizer "painel da escola" ou "telas do aluno" NÃO refaz estas partes: começa pelas outras, confere no `git log` se o commit já existe e, no fim, só integra e testa junto.

- **Reforço C (painel, cadastro):** opção "Por mês (curso)" em `src/components/painel/product-form.tsx` e `src/components/painel/charge/`. Commit começa com "Curso, cadastro".
- **Reforço D (vitrine):** cartão e tela do curso em `src/components/site/store/` e a folha de matrícula em `src/components/site/enrollment/enroll-sheet.tsx`. Commit começa com "Curso, vitrine".
- Ficam com o painel: turmas, aba Matrículas, lista de produtos. Ficam com o aluno: experimental, `/matricula/[id]`, suas aulas, Atividade, busca e textos da loja.

Reforço trabalhando nesta mesma pasta ao mesmo tempo que o servidor. Quem fizer "painel da dona" ou "telas do cliente" NÃO refaz estas partes: começa pelas outras, confere no `git log` se o commit já existe e, no fim, só integra e testa junto.

- **Reforço A (painel, ajustes):** `src/components/painel/booking-editor.tsx` (Agenda que anda sozinha) e o campo "Quando o cliente costuma voltar?" em `charge/basics.tsx` e `product-form.tsx`. Commit começa com "Agenda, ajustes da loja".
- **Reforço B (cliente, pedido):** `src/components/site/slot/` (cartão do horário, folha de remarcar, folha de cancelar) e `src/components/site/order-tracker.tsx`. Commit começa com "Agenda, pedido do cliente".
- Ficam com o painel: `/painel/agenda`, menu, Início, quadro de pedidos. Ficam com o cliente: sacola, Meus pedidos e o percurso completo no navegador.

## Aulas que se organizam sozinhas: divisão e contratos

Desenho: `specs/2026-12-28-aulas-inteligentes-design.md`. A base está pronta e testada. As funções de servidor já existem com
os tipos finais e corpo por fazer: as telas importam e compilam desde já. **O contrato é o arquivo**: quem precisar mudar uma
assinatura muda no arquivo do dono e avisa os outros. Cada um edita só os seus arquivos.

### Pronto (ninguém refaz)

| Arquivo | O que dá |
|---|---|
| `src/lib/course.ts` | `trialLessons`, `trialDays`, `trialMissCounts`, `trialInClass`, `whoBooks`; `TRIAL_DAYS`, `MAX_TRIAL_LESSONS`; `courseSessions(c, now, tz, daysAhead)` |
| `src/lib/lesson-rules.ts` | regras da escola (`parseLessonRules`, `DEFAULT_RULES`, `LIMIT_RANGE`, `rulesSummary`, `trialFitWarning`), disponibilidade (`DAY_PARTS`, `availabilityText`), `lessonIssues`, `trialUse`, `trialUntil` |
| `src/lib/lesson-plan.ts` | `planLessons`, `planText`, `planClassLessons`, `withChoices`, `resolveChoice`, `openTimes` |
| `src/lib/lesson-context.ts` | `enrollmentContext`, `newTrialContext` (tudo que as duas de cima precisam, do banco), `parseOffers`, `FORGET_SCHEDULE` |
| `src/lib/lesson-input.ts`, `trialRequestSchema` em `enrollment.ts` | o que as telas mandam, conferido igual nos dois lados |
| `src/lib/lesson-rules-server.ts` | `getLessonRules`, `saveLessonRules` |
| `src/lib/agenda-fixed.ts` em `busyBlocks` | horário fixo e turma ocupam o professor; aula dentro da turma não ocupa; `days` para ir além de 14 dias |
| ações (`lesson-actions.ts`, `planTrialLessons`) | acesso, limite de tentativas, avisos e telas de novo; chamam as funções abaixo |

### Quem faz o quê

- **S, servidor de marcar:** corpos de `lesson-booking.ts`, `agenda-weekly.ts`, `lesson-notify.ts`; `enrollments.ts`,
  `enrollment.ts`, `enrollment-notify.ts`, `agenda-blocks.ts` (só as aulas), os três `lesson-actions.ts`, `actions.ts` de
  matrícula, `course-actions.ts`, as rotas `/api/matricula/[id]` e `/api/loja/[slug]/experimental`, os dados de exemplo.
- **P, piloto:** corpos de `lesson-pilot.ts`; `scheduled-queue.ts` e a rota da fila; onde a passada diária chama
  `runLessonPilot`; `courses-server.ts` (vaga guardada, `saveClass` chamando `classTimeChanged` e `seatFreed`) e
  `painel/produtos/class-actions.ts` (devolver `notices: ClassNotice[]`).
- **D, telas da dona:** `src/components/painel/**` (curso em `charge/`, regras e horários fixos em `lessons/`, matrículas em
  `enrollments/`, turmas em `courses/`) e as páginas do painel que as mostram. Na página da agenda, só o atalho.
- **A, telas do aluno:** `src/components/site/enrollment/**`, os pedaços de curso em `src/components/site/store/**` e
  `matricula/[id]/page.tsx`.

### Regras do caminho único (S)

1. Experimental deixa de gravar `Enrollment.slot/slotMinutes/professional*`: cada aula é um `CourseLesson`. Na criação, congela
   `lessonsTotal`, `trialDays`, `missCounts`, `lessonMin`. Quem ainda lê `slot` da experimental passa a ler as aulas.
2. Dentro da turma (`classId` na matrícula): aulas com `classId`, sem professor, vindas de `planClassLessons`. Não ocupam agenda nem
   contam nos limites.
3. `whoBooks` SCHOOL: sempre NEW, só `availability` (na turma, também as aulas escolhidas). STUDENT: `lessons` vira aula na hora,
   CONFIRMED se `booking.auto`; `lessons` vazia cai no jeito da escola, com `askedAt`. Matrícula (ENROLL) sempre espera a escola.
4. Gravação dentro de `withStore`, contexto lido com o `tx`, uma aula de cada vez por `resolveChoice(withChoices(ctx, anteriores), x)`.
   Aluno: qualquer motivo recusa. Escola: `hard` recusa, o resto passa com `force`.
5. Recusou, cancelou ou terminou: `...FORGET_SCHEDULE` no mesmo update.
6. Prazo: `trialUntil` (da primeira aula que não foi desmarcada). Quantas faltam: `trialUse`.
7. Depois de gravar, `lessonsBooked(ids)`; `lessonClosed(enrollmentId)` em dada, falta e desmarcada; `seatFreed(classId)` quando a
   matrícula solta a vaga.

### Contratos para as telas

**A importa**

| Para | Chama | Recebe |
|---|---|---|
| Antes de pedir a experimental | `planTrialLessons({ slug, productId, classId, wish, keep })` | `{ ok, trial: TrialPlan }` |
| Pedir a experimental | `sendTrial(raw)` de `course-actions.ts`, corpo `trialRequestSchema` (S troca o corpo antigo; até lá ela recusa) | como hoje |
| Mostrar as aulas | `snapshot.schedule: Schedule`, `snapshot.holdUntil` (GET `/api/matricula/[id]`) | toma o lugar de `pack` |
| Montar ou trocar uma | `planMyLessons({ id, token, wish, keep, movingId? })` | `{ ok, mine: MyPlan }` |
| Gravar | `bookMyLessons({ id, token, lessons })`, `moveMyLesson({ id, token, lessonId, to })`, `cancelMyLesson` (já existe) | `{ ok, message }` |
| Dizer quando pode | `askMySchool({ id, token, ask: { availability, perWeek, professionalId, note } })` | `{ ok, message }` |
| Opções da escola | `pickMyOffers({ id, token, slots })` com `schedule.offers` | `{ ok, message }` |
| Vaga guardada | `claimMySeat({ id, token })` | `{ ok, message }` |

**D importa**

| Para | Chama | Recebe |
|---|---|---|
| Regras | `saveRulesAction(rules: LessonRules)`; ler com `getLessonRules(storeId)` | `{ ok, message, rules? }` |
| Ocupado toda semana | `listWeekly(storeId)`, `saveWeeklyAction(WeeklyInput)`, `removeWeeklyAction(id)` | `WeeklyItem[]`; `{ ok, message, field?, id?, conflicts? }` |
| Lista de matrículas | `BoardEnrollment` com `lessons`, `availability`, `perWeek`, `availabilityNote`, `askedAt`, `offersAt`, `holdUntil` | |
| Abrir o pedido | `suggestAction({ enrollmentId, wish?, keep?, movingId? })` | `{ ok, suggestion: Suggestion }` |
| Confirmar as 6 | `confirmLessonsAction({ enrollmentId, lessons, force?, reply? })` | `{ ok, message, problems? }`; sem `hard`, repetir com `force: true` |
| Trocar uma | `moveLessonAction({ lessonId, to, force? })` | igual |
| Mandar opções | `sendOffersAction({ enrollmentId, lessons, reply? })`, até 5 | `{ ok, message }` |
| Mudou a turma | resposta de salvar turma com `notices: ClassNotice[]` (quem não tem aviso ligado, com a conversa pronta) | |

**Vagas:** `takenSeats` vale para quem chega agora (conta matrículas, vagas guardadas e as livres que são de quem espera);
`seatsUsed`, para a escola (sem as livres de quem espera). `classTimeChanged(classId, before, now)` devolve `{ told, notices }`.

`LessonChoice = { slot: "AAAA-MM-DD|HH:MM", professionalId: string | null }` (null = qualquer professor que possa). Trocar uma aula
da sugestão: mandar em `keep` as outras e mostrar `days`.
