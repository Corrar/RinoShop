# Horário marcado: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a loja de serviço pode trocar a agenda por período por horário marcado (com profissionais
opcionais), e o cliente escolhe um horário livre na sacola, conferido no servidor.

**Architecture:**
- As regras ficam num módulo puro e testado, `src/lib/booking.ts`: configuração, horários livres,
  escolha de profissional, duração da sacola.
- O servidor lê os horários ocupados (`src/lib/booking-server.ts`) e valida no `createAppOrder`, dentro
  da transação que já trava a loja.
- O formato do `preferredSlot` ganha a variante `AAAA-MM-DD|HH:MM`.
- Painel, rota da agenda, sacola, quadro de pedidos e agenda do Google passam a entender a hora.

**Tech Stack:** Next.js 16, React 19, Prisma 6 (Postgres), zod 4, Tailwind v4, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-18-horario-marcado-design.md`

## Global Constraints

- **Modo:** `booking.mode` é `"PERIOD"` (padrão, o que existe) ou `"TIME"`. O intervalo `booking.step`
  é 15, 30 ou 60 (padrão 30).
- **Profissionais:** até 10, cada uma `{ id, name (1–40), days: number[] }`. Os dias vão de 0 a 6, com
  0 = domingo, como em `openingHours`.
- **Horário livre:**
  - o atendimento `[início, início+duração)` cabe inteiro num intervalo do `openingHours` do dia da
    semana;
  - começa em `abertura + k·step`;
  - começa ≥ agora + 30 min (fuso `America/Sao_Paulo`);
  - não se sobrepõe a pedido não cancelado da mesma profissional;
  - pedido com hora e `professionalId` nulo ocupa todas as profissionais.
- **Duração:** soma de `durationMin × qty` só dos itens com `durationMin > 0`. Se der 0, a sacola não
  pede horário.
- **Dias:** os mesmos 14 dias de `SLOT_DAYS_AHEAD`.
- **Pedido com horário válido** passa pela checagem de loja fechada (`storeClosedMessage`), mas não pela
  pausa `acceptingOrders`.
- **Pedido grava:** `preferredSlot "AAAA-MM-DD|HH:MM"`, `slotMinutes`, `professionalId` e
  `professionalName`.
- **Pedido antigo por período** não ocupa horário.
- **No modo período**, pedido com hora conta no período em que cai: `< 12:00` MORNING, `< 18:00`
  AFTERNOON, senão EVENING.
- **Mensagem de conflito:** "Esse horário acabou de ser marcado. Escolha outro."
- **Textos:** português do Brasil, no tom atual.

## Review Focus

1. **Profissional cadastrada depois de pedidos sem nome:** o horário desses pedidos fica ocupado para
   todas. Teste na Task 1.
2. **Sacola mista** (serviço com duração + produto sem duração): só o serviço conta. **Só produtos:** não
   pede horário. Teste nas Tasks 1 e 2.
3. **Às 21h**, com a loja fechada, marcar 09:30 de amanhã funciona. A pausa "Recebendo pedidos" bloqueia.
   Teste na Task 2.
4. **Horário forjado:** fora do funcionamento, fora do passo, no passado ou com profissional de outra
   loja. O servidor recusa. Teste na Task 2.
5. **Voltar ao modo período:** pedidos com hora enchem o período certo. Teste na Task 2.

---

### Task 1: regras puras e formato do horário

**Files:**
- Create: `src/lib/booking.ts`
- Modify: `src/lib/preferred-slot.ts`
- Test: `tests/unit/booking.test.ts`
- Test: `tests/unit/preferred-slot.test.ts` (já existe: acrescentar)

**Interfaces:**
- Produces (`booking.ts`):
  - `type Professional = { id: string; name: string; days: number[] }`
  - `type Booking = { mode: "PERIOD" | "TIME"; step: 15 | 30 | 60; pros: Professional[] }`
  - `parseBooking(v: unknown): Booking` limpa o que vier. Profissional sem nome ou sem dia válido sai.
    Corta em 10. `step` inválido vira 30.
  - `timeBookingOn(b: Booking, openingHours: string): boolean` é `mode === "TIME"` e há pelo menos um
    intervalo no `openingHours`.
  - `bookingMinutes(items: { durationMin?: number | null; qty: number }[]): number`
  - `type Busy = { day: string; start: number; end: number; pro: string | null }` (minutos do dia)
  - `freeTimes(opts: { day: string; openingHours: string; step: number; minutes: number; busy: Busy[]; pros: Professional[]; pro: string | null; now?: Date }): string[]` devolve `"HH:MM"` em ordem.
  - `pickProfessional(opts: same as freeTimes & { time: string }): Professional | "none" | null`.
    Devolve a profissional livre (a escolhida, ou a primeira livre na ordem do cadastro). Devolve
    `"none"` quando a loja não tem profissionais e o horário está livre, e `null` quando não há vaga.
  - `toMinutes("09:30") === 570`; `periodOfTime("09:30") === "MORNING"`.
- Produces (`preferred-slot.ts`):
  - `parseSlot` devolve `{ day, period: SlotPeriod } | { day, time: string } | null`. Use os type guards
    `isTimeSlot(s)` e `isPeriodSlot(s)` exportados.
  - `cleanSlot` aceita `"AAAA-MM-DD|HH:MM"` (HH 00–23, MM 00/15/30/45 e qualquer múltiplo de 5) dentro
    dos 14 dias. Não checa ocupação.
  - `slotText(raw, now?, extra?: { minutes?: number | null; professional?: string | null })` gera
    `"sábado, 19/12, às 09:30 · com Ana · 1h"`. A duração vem como `"30 min"`, `"1h"`, `"1h30"`.

- [ ] **Step 1: testes que falham** em `tests/unit/booking.test.ts`. Use
  `openingHours = {"6":[["08:00","12:00"],["14:00","18:00"]]}` e `day` = um sábado fixo,
  `now` = sexta 10:00 de São Paulo.
  - `parseBooking({mode:"TIME",step:45,pros:[{id:"a",name:" Ana ",days:[6,9]},{id:"b",name:"",days:[1]}]})`
    → `{mode:"TIME",step:30,pros:[{id:"a",name:"Ana",days:[6]}]}`.
  - `freeTimes` com 60 min, passo 30, sem ocupado: começa com `["08:00","08:30","09:00","09:30","10:00","10:30","11:00","14:00"]`
    e termina em `"17:00"`. Nada atravessa o almoço.
  - ocupado `{start:570,end:630,pro:null}` (09:30–10:30) e 60 min: some `"09:00"`, `"09:30"` e
    `"10:00"`; fica `"08:30"` e `"10:30"`.
  - profissionais Ana (dias [6]) e Bia (dias [6]), ocupado só da Ana às 09:00–10:00:
    - `pro:null` mantém `"09:00"` (a Bia está livre);
    - `pro:"a"` tira o `"09:00"`;
    - `pickProfessional({time:"09:00", pro:null})` devolve a Bia.
  - ocupado com `pro:null` às 09:00–10:00 e profissionais Ana e Bia: `"09:00"` some para os dois
    (Review Focus 1).
  - profissional que não atende sábado (`days:[1]`): `freeTimes` com `pro` dela devolve `[]`.
  - hoje = sábado 09:10: o primeiro horário é `"10:00"` (≥ 09:40 no passo de 30).
  - `bookingMinutes([{durationMin:60,qty:1},{durationMin:null,qty:3},{durationMin:30,qty:2}]) === 120`.
    `bookingMinutes([{qty:2}]) === 0` (Review Focus 2).
  - em `tests/unit/preferred-slot.test.ts`:
    - `cleanSlot("<sábado>|09:30", now)` passa;
    - `"<sábado>|9:30"`, `"<sábado>|24:00"` e `"<sábado>|09:31"` dão `null`;
    - `slotText("<sábado>|09:30", now, {minutes:90, professional:"Ana"})` →
      `"amanhã, às 09:30 · com Ana · 1h30"`;
    - o formato com período continua igual.
- [ ] **Step 2:** `npx vitest run tests/unit/booking.test.ts tests/unit/preferred-slot.test.ts`.
  Expected: FAIL (módulo ausente / formato novo).
- [ ] **Step 3: implementar.** Arrume quem usa `parseSlot(...).period`:
  - `periodOver`: um horário com hora "passou" quando `início < agora`;
  - `orders.ts` linha ~530;
  - `calendar-feed.ts` `slotTimes`, que neste passo pode devolver `null` para horário com hora: a
    Task 5 completa;
  - `service-agenda.ts` `slotRefusal`, que devolve `null` para horário com hora: o modo período
    ignora.

  Rode `npx tsc --noEmit -p .`.
- [ ] **Step 4:** os mesmos testes e mais `tests/unit` inteiro. Expected: PASS.
- [ ] **Step 5:** commit "Horário marcado: regras e formato do horário".

### Task 2: banco, conferência no pedido e modo período

**Files:**
- Modify: `prisma/schema.prisma`
  - Store: `booking Json @default("{}")`;
  - Order: `slotMinutes Int?`, `professionalId String?`, `professionalName String?`.
- Create: `prisma/migrations/20270108000100_booking/migration.sql`
- Create: `src/lib/booking-server.ts`
- Modify:
  - `src/lib/orders.ts`: `priceOrder` lê `booking` e `openingHours`; `createAppOrder` faz a
    validação; o input ganha `professionalId: z.string().max(40).nullable().optional()`;
  - `src/lib/service-agenda-server.ts`: `countSlots` põe os horários com hora no período deles e em
    `|ANY`.
- Test: `tests/db/booking-orders.test.ts`

**Interfaces:**
- Consumes: tudo da Task 1.
- Produces:
  - `busyBlocks(tx, storeId: string, now?: Date): Promise<Busy[]>`: pedidos não cancelados, de hoje em
    diante, com hora; `end = start + (slotMinutes ?? 30)`;
  - no pedido, quando `timeBookingOn` e `bookingMinutes(itens) > 0`:
    - sem horário com hora: `OrderError("Escolha o dia e o horário do atendimento antes de enviar.")`;
    - horário que não está em `freeTimes` ou sem profissional livre:
      `OrderError("Esse horário acabou de ser marcado. Escolha outro.")`;
    - grava `slotMinutes`, `professionalId` (`null` se `"none"`) e `professionalName`;
  - com horário válido, a checagem de loja fechada não bloqueia. Em qualquer outro caso, nada muda.

- [ ] **Step 1: testes que falham** em `tests/db/booking-orders.test.ts`. Siga o padrão do
  `describe("serviços: perguntas e agenda")` de `tests/db/orders.test.ts`: loja `cantina-da-nonna`,
  serviço de teste com `durationMin` 60, `afterAll` restaura `booking`, `openingHours`,
  `offersServices` e apaga os pedidos.
  - um sábado entre 2 e 8 dias à frente, com `openingHours` sábado 08–12 / 14–18 e booking TIME com
    passo 30 e sem profissionais:
    - marca 09:00 e passa;
    - de novo 09:30 dá "Esse horário acabou de ser marcado…" (sobrepõe);
    - 10:00 passa;
  - recusas (Review Focus 4): `|12:30` (almoço), `|09:10` (fora do passo), `|07:00` e um sábado com
    `|25:00` (inválido) não gravam;
  - sem horário, com serviço na sacola: "Escolha o dia e o horário…";
  - só um produto sem duração: passa sem horário (Review Focus 2);
  - profissionais Ana e Bia (sábado):
    - `professionalId:"a"` às 14:00 passa e grava `professionalName:"Ana"`;
    - sem preferência às 14:00 grava a Bia;
    - a terceira às 14:00 é recusada;
  - `professionalId` de quem não existe é recusado;
  - **loja fechada agora** (`openingHours` sem o dia de hoje e o sábado aberto): pedido com horário
    passa. Com `acceptingOrders:false` é recusado (Review Focus 3);
  - **modo período** com um pedido `|09:30` gravado e agenda `{"6":{MORNING:1}}`: `book(slot MORNING)`
    dá "Esse período acabou de lotar" (Review Focus 5).
- [ ] **Step 2:** `npx prisma migrate dev --name booking --create-only`. Renomeie a pasta para
  `20270108000100_booking`, aplique com `npx prisma migrate dev` e rode o teste. Expected: FAIL.
- [ ] **Step 3: implementar.** O `book` de teste precisa aceitar `professionalId`.
- [ ] **Step 4:** `npx vitest run tests/db/booking-orders.test.ts tests/db/orders.test.ts`.
  Expected: PASS.
- [ ] **Step 5:** commit "Horário marcado: banco e conferência no pedido".

### Task 3: rota da agenda e sacola

**Files:**
- Modify: `src/app/api/loja/[slug]/agenda/route.ts`. No modo TIME, aceita `?min=<1–720>&pro=<id>` e
  responde
  `{ agenda: true, mode: "time", pros: {id,name}[], days: { day, label, times: string[] }[] }`.
  Com `min` 0 ou ausente responde `{ agenda: false, days: [] }`. O modo período fica como está e ganha
  `mode: "period"`.
- Modify: `src/components/site/cart/cart-sheet.tsx`
  - **mostra quando:** só se a resposta for `mode:"time"` e a duração da sacola for > 0;
  - **profissional:** pílulas com "Sem preferência" e os nomes, quando houver profissionais;
  - **dias:** chips, com o dia sem horário apagado;
  - **horários:** grade de botões `HH:MM`;
  - **envio:** manda `preferredSlot "dia|HH:MM"` e `professionalId`. Trocar a sacola, a profissional ou
    o dia recarrega;
  - **erro de conflito:** recarrega a agenda (o `agendaTick` já existe).
- Modify: o cliente que monta o envio (`cart.ts` / `createAppOrder` input) para levar
  `professionalId`.
- Test: `tests/db/agenda-route.test.ts` (criar), chamando o `GET` direto como o
  `tests/db/wallet-route.test.ts` faz:
  - TIME sem `min` → `agenda:false`;
  - com `min=60` → sábado tem `"08:00"` e não tem `"11:30"`;
  - `pro` desconhecido → `times` vazios.

- [ ] **Step 1:** os testes da rota. Expected FAIL.
- [ ] **Step 2:** implementar a rota, até PASS.
- [ ] **Step 3:** implementar a sacola. Rode `npx tsc --noEmit -p .` e eslint nos arquivos.
- [ ] **Step 4:** no navegador (Pixel 7, servidor local), com a loja de teste em TIME e Ana/Bia:
  - escolher a Bia → sábado → 14:00 → enviar;
  - o pedido aparece;
  - repetir a mesma escolha → o horário 14:00 da Bia some.

  Tire os prints.
- [ ] **Step 5:** commit "Horário marcado: rota da agenda e sacola".

### Task 4: painel da loja

**Files:**
- Modify: `src/components/painel/agenda-editor.tsx`, ou crie `booking-editor.tsx` ao lado.
  - **modo:** `OptionCard` "Por período" / "Horário marcado";
  - **intervalo:** `PillRadio` 15/30/60;
  - **profissionais:** lista com nome, chips dos dias e remover, com "Adicionar profissional" até 10;
  - **campo do formulário:** `<input type="hidden" name="booking">`;
  - **sem horário de funcionamento:** o editor mostra "Cadastre o horário de funcionamento para usar
    horário marcado" e não deixa escolher TIME.
- Modify:
  - `src/lib/service-product.ts`: `readStoreServiceFields` lê `booking` com `parseBooking`, com limite
    de tamanho como o `AGENDA_JSON_MAX`;
  - `src/app/painel/loja/actions.ts`: grava `booking`. Grava TIME só se `openingHours` tiver
    intervalos; senão devolve o erro
    `{ booking: ["Cadastre o horário de funcionamento antes."] }`;
  - `src/app/painel/loja/page.tsx`: passa `parseBooking(store.booking)` e a contagem de pedidos futuros
    por período (`preferredSlot` de hoje em diante, não cancelados, sem hora). O editor mostra
    "Você tem N pedidos marcados por período. Combine o horário com esses clientes." quando o modo
    TIME está escolhido e N > 0.
- Test: em `tests/db/` existente para as ações da loja, ou num `tests/db/booking-settings.test.ts`
  novo:
  - salvar TIME sem horário de funcionamento é recusado;
  - com horário, grava `parseBooking` limpo.

- [ ] **Step 1:** testes que falham. **Step 2:** implementar. **Step 3:** PASS, mais tsc e eslint.
- [ ] **Step 4:** print do editor no Pixel 7.
- [ ] **Step 5:** commit "Horário marcado: painel".

### Task 5: mostrar a hora em todo lugar

**Files:**
- Modify:
  - `src/lib/calendar-feed.ts`: `CalendarOrder` ganha `slotMinutes` e `professionalName`. `slotTimes`
    com hora faz início → início + `slotMinutes ?? 30`, no fuso de São Paulo. O título ganha
    `· Ana`;
  - `src/lib/calendar-feed-server.ts` e `src/lib/google-calendar-sync.ts`: selecionam os campos
    novos;
  - `src/components/painel/order-board.tsx` e `order-dialog.tsx`: `slotText(o.preferredSlot,
    undefined, { minutes: o.slotMinutes, professional: o.professionalName })`. No quadro o prefixo é
    "Marcado para" quando há hora e "Prefere" quando é período;
  - `src/app/painel/pedidos/[id]/imprimir/page.tsx` e `src/app/(site)/pedido/[id]/page.tsx`: o mesmo
    texto. Os selects ganham os campos novos.
- Test: `tests/unit/calendar-feed.test.ts` (existente: acrescentar):
  - `slotTimes("2026-12-19|09:30", 90)` → início `20261219T123000Z` e fim `20261219T140000Z`;
  - o formato com período continua igual.

- [ ] **Step 1:** teste que falha. **Step 2:** implementar. **Step 3:** PASS, mais tsc e eslint.
- [ ] **Step 4:** print do quadro de pedidos com o pedido marcado.
- [ ] **Step 5:** commit "Horário marcado: hora no quadro, pedido e agenda do Google".

## Fechamento

- [ ] Suíte completa `npx vitest run`: tudo passa.
- [ ] Revisão final do branch (Final Review do executing-plans).
- [ ] PR, CI verde, merge, deploy (health e erros) e Asana.
