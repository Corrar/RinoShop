# Serviços por ramo: plano de implementação

> **Para agentes:** sub-skill obrigatória: use superpowers:subagent-driven-development ou superpowers:executing-plans para implementar este plano tarefa a tarefa. Os passos usam caixas `- [ ]` para acompanhamento.

**Objetivo.** Lojas de serviço escolhem um ramo, que traz sugestões e opções prontas e um formulário sem estoque. Cada serviço passa a ter duração e até 3 perguntas ao cliente. A loja define uma agenda por período com limite de vagas, e o servidor recusa período lotado.

**Arquitetura.**
- Quatro campos novos e aditivos no banco:
  - `Store.serviceKind`
  - `Store.serviceAgenda`
  - `Product.durationMin`
  - `Product.questions`
- Regras puras (sem servidor) em três módulos de `src/lib`, testados com Vitest:
  - `service-kinds`
  - `service-questions`
  - `service-agenda`
- O checkout confere respostas e vagas dentro da transação do pedido.
- A vitrine busca a disponibilidade numa rota sem cache.

**Stack.** Next.js 16.5 (`src/proxy.ts`), React 19.3 com React Compiler, Tailwind v4, Prisma 6.19 / Postgres, zod 4, Vitest, Playwright.

**Desenho:** `docs/superpowers/specs/2026-12-16-servicos-por-ramo-design.md`

## Restrições globais

- Antes de escrever uma rota ou um componente de servidor, ler o guia em `node_modules/next/dist/docs/`. Os `params` de rota são `Promise`.
- A migração é só aditiva e tem valores padrão:
  - `serviceKind TEXT NULL`
  - `serviceAgenda JSONB NOT NULL DEFAULT '{}'`
  - `durationMin INTEGER NULL`
  - `questions JSONB NOT NULL DEFAULT '[]'`
- A pasta da migração é `prisma/migrations/20261231000100_service_kinds`. Ela roda sozinha no build de produção.
- Ramos: `beauty`, `auto`, `install`, `health`, `other`. Rótulos:
  - Beleza e Barbearia
  - Lava-jato e Estética automotiva
  - Instalação e manutenção
  - Saúde
  - Outros serviços
- Duração: de 15 a 480 minutos, em passos de 15, ou `null`.
- Perguntas:
  - até 3 por serviço;
  - `label` com até 60 caracteres;
  - tipo `text`, `yesno` ou `choice`;
  - `choice` com 2 a 6 opções de até 40 caracteres;
  - resposta com até 80 caracteres.
- Agenda: vagas de 0 a 20 por dia da semana (0 = domingo) e por período (`MORNING`, `AFTERNOON`, `EVENING`). Agenda `{}` quer dizer sem limite, igual a hoje.
- Lotação:
  - um período específico lota quando os pedidos dele chegam à capacidade;
  - `ANY` lota quando o total de pedidos do dia chega à soma das capacidades;
  - não contam pedidos com `status = "CANCELLED"`.
- Textos em português do Brasil, no tom do app. Sem identificadores de modelo em commits.
- Não rodar Prettier. Commits com o rodapé de sempre (`Co-Authored-By` / `Claude-Session`).

## Foco da revisão

1. **Período que lota enquanto o cliente está com a sacola aberta.** O servidor recusa com uma mensagem clara: "Esse período acabou de lotar. Escolha outro dia ou horário." Teste em `tests/db/orders.test.ts` (Tarefa 4).
2. **Produto que ganha uma pergunta obrigatória depois que o cliente pôs o item na sacola.** O envio é recusado com "Responda as perguntas de X". A ficha permite responder de novo. Teste de `priceOrder` (Tarefa 4).
3. **JSON malformado ou hostil em `questions` ou `serviceAgenda`** (vindo do formulário ou do banco). O parse descarta o que é inválido e nunca lança erro. Testes unitários (Tarefas 2 e 3).
4. **Loja que deixa de ser de serviço, mas guarda agenda e perguntas.**
   - A agenda só vale quando `storeKindOf(...) === "service"`.
   - As perguntas continuam funcionando; elas não dependem do tipo.
   - Teste da Tarefa 4.
5. **Mesmo serviço com respostas diferentes na sacola.** São linhas separadas; com respostas iguais, somam a quantidade. Teste de `lineKey` (Tarefa 4).

---

### Tarefa 1: banco e ramos

**Arquivos:**
- Modificar: `prisma/schema.prisma`, com os quatro campos e comentários `///` no estilo dos vizinhos.
- Criar: `prisma/migrations/20261231000100_service_kinds/migration.sql`
- Criar: `src/lib/service-kinds.ts`
- Teste: `tests/unit/service-kinds.test.ts`

**Interfaces que esta tarefa produz:**
```ts
export type ServiceKind = "beauty" | "auto" | "install" | "health" | "other";
export const SERVICE_KINDS: readonly { id: ServiceKind; label: string; hint: string }[];
export function cleanServiceKind(v: unknown): ServiceKind | null;
/** beleza→beauty, automotivo→auto, saude→health, servicos→install, resto→other */
export function defaultServiceKind(categorySlug: string | null | undefined): ServiceKind;
/** até 6 serviços sugeridos por ramo: nome, preço sugerido (centavos), priceType, durationMin, seção */
export function serviceSuggestions(kind: ServiceKind): { name: string; section: string; price: number; priceType: "FIXED" | "FROM" | "QUOTE"; durationMin: number | null }[];
/** predefinições de opções do ramo, no formato dos PRESETS de product-options */
export function optionPresets(kind: ServiceKind): { label: string; min: number; max: number; choices: string[] }[];
/** perguntas sugeridas do ramo (o lojista adiciona com um toque) */
export function questionPresets(kind: ServiceKind): Omit<ServiceQuestion, "id">[];
```
`ServiceQuestion` vem da Tarefa 2. Esta tarefa importa só o tipo; se ajudar a ordem, crie os dois arquivos juntos.

Conteúdo mínimo obrigatório das predefinições:
- **auto:** "Porte do veículo" com P / M / G / SUV ou caminhonete (min 1, max 1). Pergunta "Modelo do carro" (texto, obrigatória).
- **install:** "Potência" com 9.000 / 12.000 / 18.000 / 24.000 BTUs (min 1, max 1). Pergunta "Já tem o suporte instalado?" (sim/não).
- **beauty:** "Comprimento do cabelo" com Curto / Médio / Longo (min 1, max 1).
- **health:** pergunta "É primeira consulta?" (sim/não).
- **other:** nenhuma predefinição de opções.

- [ ] **Passo 1: escrever os testes.**
  - `defaultServiceKind("automotivo") === "auto"`, `defaultServiceKind("beleza") === "beauty"`, `defaultServiceKind("moda") === "other"`.
  - `cleanServiceKind("x") === null` e `cleanServiceKind("auto") === "auto"`.
  - `optionPresets("auto")[0].label === "Porte do veículo"`.
  - Toda sugestão de todo ramo passa em `cleanDuration` (Tarefa 2) e tem `name.length <= 80`.
- [ ] **Passo 2:** `npx vitest run tests/unit/service-kinds.test.ts`. Esperado: FALHA (o módulo não existe).
- [ ] **Passo 3:** implementar `service-kinds.ts`, o schema e a migração. Rodar `npx prisma migrate dev --name service_kinds --create-only` só para conferir o SQL; manter o nome de pasta da restrição global. Depois aplicar no banco local com `npx prisma migrate deploy`.
- [ ] **Passo 4:** os testes passam e `npx tsc --noEmit` fica limpo.
- [ ] **Passo 5:** commit "Serviços por ramo: campos novos e modelos de cada ramo".

### Tarefa 2: duração e perguntas (regras puras)

**Arquivos:**
- Criar: `src/lib/service-questions.ts`
- Teste: `tests/unit/service-questions.test.ts`

**Interfaces que esta tarefa produz:**
```ts
export const MAX_QUESTIONS = 3, QUESTION_LABEL_MAX = 60, CHOICE_MAX = 6, CHOICE_TEXT_MAX = 40, ANSWER_MAX = 80;
export type ServiceQuestion = { id: string; label: string; kind: "text" | "yesno" | "choice"; required: boolean; choices?: string[] };
export type Answered = { q: string; a: string };
export function parseQuestions(v: unknown): ServiceQuestion[];           // nunca lança; descarta o inválido; corta em 3
export function cleanDuration(v: unknown): number | null;               // 15..480 múltiplo de 15, senão null
export function durationText(min: number | null | undefined): string;   // 30→"≈ 30 min", 60→"≈ 1h", 90→"≈ 1h30", null→""
export function cleanAnswers(qs: ServiceQuestion[], raw: Record<string, unknown> | undefined):
  { ok: true; answers: Answered[]; key: string } | { ok: false; missing: string };
```
Regras de `cleanAnswers`:
- **yesno** aceita só "Sim" ou "Não".
- **choice** aceita só uma das opções.
- **text** é aparado, tem espaços colapsados e vai até `ANSWER_MAX`.
- Pergunta obrigatória vazia devolve `{ok:false, missing: label}`.
- Pergunta opcional vazia fica de fora de `answers`.
- `key` é uma string estável com as respostas em ordem de pergunta, para entrar na chave da linha.

- [ ] **Passo 1: escrever os testes.**
  - `parseQuestions` descarta: item sem label; `choice` com menos de 2 opções; `kind` desconhecido; mais de 3 itens.
  - `parseQuestions("lixo")` devolve `[]`.
  - `cleanDuration(45) === 45`, `cleanDuration(50) === null`, `cleanDuration(495) === null`.
  - `durationText(90) === "≈ 1h30"`.
  - `cleanAnswers`:
    - obrigatória faltando → `{ok:false, missing:"Modelo do carro"}`;
    - `choice` fora da lista → falha;
    - texto de 200 caracteres → cortado em 80;
    - mesmas respostas → mesmo `key`.
- [ ] **Passo 2:** `npx vitest run tests/unit/service-questions.test.ts`. Esperado: FALHA.
- [ ] **Passo 3:** implementar.
- [ ] **Passo 4:** os testes passam.
- [ ] **Passo 5:** commit "Serviços por ramo: duração e perguntas ao cliente".

### Tarefa 3: agenda e lotação (regras puras + contagem no banco)

**Arquivos:**
- Criar: `src/lib/service-agenda.ts` (puro)
- Criar: `src/lib/service-agenda-server.ts` (Prisma)
- Teste: `tests/unit/service-agenda.test.ts`

**Interfaces que esta tarefa produz:**
```ts
export type AgendaPeriod = "MORNING" | "AFTERNOON" | "EVENING";
export type Agenda = Partial<Record<"0"|"1"|"2"|"3"|"4"|"5"|"6", Partial<Record<AgendaPeriod, number>>>>;
export type SlotCounts = Record<string /* "YYYY-MM-DD|PERIOD" */, number>;
export type DayAvailability = { day: string; label: string; periods: Record<AgendaPeriod | "ANY", "free" | "full" | "closed"> };
export function parseAgenda(v: unknown): Agenda;          // nunca lança; vagas inteiras 0..20; descarta o resto
export const hasAgenda: (a: Agenda) => boolean;           // alguma vaga > 0
export function availability(a: Agenda, counts: SlotCounts, now?: Date): DayAvailability[]; // os 14 dias de slotDays(now)
export function slotRefusal(a: Agenda, counts: SlotCounts, slot: string | null, now?: Date): string | null;
// server:
export function countSlots(tx: Prisma.TransactionClient | typeof db, storeId: string, now?: Date): Promise<SlotCounts>;
```
Detalhes:
- `availability` usa o dia da semana no fuso de SP. Use `slotDays`/`slotDay` de `preferred-slot.ts`; o weekday sai da data `YYYY-MM-DD`.
- Período com capacidade 0 ou ausente fica `closed`. `ANY` fica `closed` quando o dia inteiro é 0.
- `slotRefusal`:
  - sem agenda ou `slot` null → `null`;
  - período fechado → "A loja não atende nesse período. Escolha outro.";
  - período lotado → "Esse período acabou de lotar. Escolha outro dia ou horário.".
- `countSlots` agrupa `Order.preferredSlot` da loja, para slots com dia ≥ hoje e `status != "CANCELLED"`. Use `groupBy` ou `$queryRaw`. A chave de `ANY` também conta no total do dia: `availability` soma por dia todas as chaves que começam com o dia.

- [ ] **Passo 1: escrever os testes.**
  - Agenda `{ "6": { MORNING: 2 } }` (sábado) com counts `{ "<sábado>|MORNING": 2 }`:
    - MORNING do sábado = "full", AFTERNOON = "closed", ANY = "full";
    - domingo inteiro "closed".
  - Com counts `{ "<sábado>|ANY": 1 }`: MORNING continua "free" e ANY continua "free" (1 < 2).
  - `slotRefusal` devolve a mensagem de lotado.
  - `parseAgenda({ "1": { MORNING: 99, NIGHT: 3 } })` devolve `{ "1": { MORNING: 20 } }`.
  - `parseAgenda(null)` devolve `{}`.
  - Use `now` fixo, por exemplo `new Date("2026-12-16T12:00:00-03:00")`, quarta-feira.
- [ ] **Passo 2:** rodar os testes. Esperado: FALHA.
- [ ] **Passo 3:** implementar os dois arquivos.
- [ ] **Passo 4:** os testes passam e o `tsc` fica limpo.
- [ ] **Passo 5:** commit "Serviços por ramo: agenda com vagas por período".

### Tarefa 4: sacola, pedido e checkout

**Arquivos:**
- Modificar: `src/lib/cart.ts`
- Modificar: `src/lib/orders.ts`
- Teste: `tests/unit/cart.test.ts` (existente; acrescentar)
- Teste: `tests/db/orders.test.ts` (acrescentar o `describe` "serviços: perguntas e agenda")

**Interfaces.** Esta tarefa consome as Tarefas 2 e 3 e produz:
- `StoredLine.answers?: Record<string, string>`.
- `lineKey(productId, note, options = [], answersKey = "")`: o `answersKey` entra depois das opções com o separador `#`.
- `addLine(lines, productId, qty, note = "", options = [], answers?: Record<string,string>)`.
- `CartProduct.questions?: ServiceQuestion[]` e `CartProduct.durationMin?: number | null`.
- `CartLine.answered: Answered[]` e `CartLine.durationMin?: number | null`.
- `resolveLines`: a linha cujas respostas não passam em `cleanAnswers` continua, com `answered: []` e `needsAnswers: true`. Isso deixa a sacola pedir a resposta em vez de sumir com o item.
- `orderInputSchema`: em `lines[]`, `answers: z.record(z.string().max(24), z.string().max(ANSWER_MAX)).optional()`.
- `OrderItem.answers?: Answered[]` e `OrderItem.durationMin?: number | null`. `readOrderItems` lê os dois com segurança.
- `priceOrder`:
  - seleciona `questions` e `durationMin`;
  - lança `OrderError("Responda as perguntas de ${p.name} antes de enviar.")` se `cleanAnswers` falhar;
  - seleciona da loja `serviceAgenda`, `offersServices` e a categoria, para saber o tipo.
- `createAppOrder`: dentro do `$transaction`, antes de `reserveStock`, quando a loja é de serviço e `hasAgenda`, faz `const refusal = slotRefusal(agenda, await countSlots(tx, storeId), cleanSlot(input.preferredSlot))` e, se houver recusa, `throw new OrderError(refusal)`.
- `buildOrderMessage`: depois das opções de cada item, uma linha `   _${q}:_ ${a}` por resposta.

- [ ] **Passo 1: escrever os testes unitários.**
  - Mesmo produto com respostas diferentes dá `key` diferente; com respostas iguais, `addLine` soma.
  - A mensagem contém `_Modelo do carro:_ Gol`.
- [ ] **Passo 2: escrever os testes de banco.**
  1. Serviço com pergunta obrigatória, sem resposta → `createAppOrder` rejeita com "Responda as perguntas".
  2. Com resposta, o pedido grava `items[0].answers = [{q:"Modelo do carro", a:"Gol"}]`.
  3. Agenda com sábado MORNING = 1: o primeiro pedido para o slot passa; o segundo rejeita com "acabou de lotar".
  4. O pedido cancelado libera a vaga.
  5. Loja com agenda mas `offersServices=false` numa categoria que não é de serviço → a agenda é ignorada.
- [ ] **Passo 3:** `npx vitest run tests/unit/cart.test.ts tests/db/orders.test.ts`. Esperado: FALHA.
- [ ] **Passo 4:** implementar.
- [ ] **Passo 5:** rodar a suíte inteira com `npx vitest run`. Esperado: tudo passa (313 + novos).
- [ ] **Passo 6:** commit "Serviços por ramo: respostas e vagas conferidas no pedido".

### Tarefa 5: painel, formulário do serviço

**Arquivos:**
- Modificar: `src/components/painel/product-form.tsx`
- Modificar: `src/components/painel/product-options.tsx`
- Criar: `src/components/painel/service-questions-editor.tsx`
- Criar: `src/components/painel/service-preview.tsx`
- Modificar: `src/app/painel/produtos/actions.ts`
- Modificar: as páginas `novo` e `[id]`, que passam `serviceKind`.

**Interfaces:**
- `ProductForm` recebe `serviceKind?: ServiceKind | null`; o tipo de serviço já vem de `services`.
- `ProductOptions` recebe `presets?: ReturnType<typeof optionPresets>`. O padrão são os `PRESETS` atuais de comida.
- O editor de perguntas grava um `<input type="hidden" name="questions" value={JSON.stringify(...)}>`.
- `saveProduct`:
  - lê `durationMin` com `cleanDuration` e `questions` com `parseQuestions`;
  - para loja de serviço, força `stock: null` e `leadTimeDays: null`.

Comportamento quando `services` é verdadeiro:
- esconde as seções de estoque e "sob encomenda";
- mostra o seletor "Duração" (vazio = "Não informar", depois 15 min … 8h);
- mostra "O que o cliente precisa informar", com botões das `questionPresets` e "Nova pergunta" (até 3);
- os botões de adicionais vêm de `optionPresets(kind)`.

A prévia "Como o cliente vê" reaproveita `Price` e `PriceTag` da vitrine, com nome, preço, duração e as perguntas.

- [ ] **Passo 1: teste da action** em `tests/db/products.test.ts`, criando o arquivo se não existir e seguindo o padrão de `orders.test.ts`. Salvar um serviço com `questions` hostil e `durationMin=50` grava `questions` limpas e `durationMin=null`; numa loja de serviço, `stock` vai a `null`.
- [ ] **Passo 2:** rodar o teste. Esperado: FALHA.
- [ ] **Passo 3:** implementar a action e a interface.
- [ ] **Passo 4:** os testes passam; `tsc` e `npx eslint src` sem erros novos.
- [ ] **Passo 5:** commit "Serviços por ramo: formulário do serviço com duração, perguntas e prévia".

### Tarefa 6: painel, ramo e agenda da loja

**Arquivos:**
- Modificar: `src/components/painel/store-form.tsx`, com o seletor de ramo e o editor de agenda quando é serviço.
- Modificar: `src/components/painel/onboarding-wizard.tsx`, com o seletor de ramo depois de "Eu presto serviços" ou de uma categoria de serviço. O padrão é `defaultServiceKind`.
- Criar: `src/components/painel/agenda-editor.tsx`, uma grade de 7 dias × 3 períodos com contador de 0 a 20, o botão "Copiar segunda para todos os dias úteis" e o texto "Sem agenda, o cliente escolhe qualquer dia e período."
- Modificar: `src/app/painel/loja/actions.ts` (`updateStore`) e a action do onboarding. Elas leem `serviceKind` com `cleanServiceKind` e `serviceAgenda` com `parseAgenda` a partir de um campo hidden JSON.
- Modificar: `src/app/painel/produtos/page.tsx`. Com loja de serviço e catálogo vazio, mostra o cartão "Comece com os serviços mais comuns de <ramo>". Ele cria as `serviceSuggestions` escolhidas pela action nova `addSuggestedServices(names: string[])` em `produtos/actions.ts`, que respeita o limite de produtos do plano.

- [ ] **Passo 1: teste de banco.**
  - `updateStore` grava a agenda limpa: um valor 99 vira 20.
  - `addSuggestedServices` cria só nomes que existem nas sugestões do ramo e não passa de `maxProducts`.
- [ ] **Passo 2:** rodar. Esperado: FALHA.
- [ ] **Passo 3:** implementar.
- [ ] **Passo 4:** os testes passam; `tsc` limpo.
- [ ] **Passo 5:** commit "Serviços por ramo: ramo da loja, agenda e serviços sugeridos".

### Tarefa 7: vitrine e sacola

**Arquivos:**
- Criar: `src/app/api/agenda/[storeId]/route.ts`
  - `GET` devolve `{ agenda: boolean, days: DayAvailability[] }` com `Cache-Control: no-store`;
  - loja inexistente ou não aprovada → 404;
  - aplica o rate limit existente (`src/lib/rate-limit.ts`).
- Modificar: `src/app/(site)/loja/[slug]/page.tsx` e `src/components/site/store/types.ts`, para levar `durationMin` e `questions` ao `MenuProduct`.
- Modificar: `src/components/site/store/product-sheet.tsx`
  - perguntas: texto em `Input`; sim/não e escolha em pílulas;
  - obrigatória marcada com "obrigatório";
  - o botão "Adicionar" fica desabilitado até as obrigatórias serem respondidas, com a explicação no botão;
  - duração "≈ 1h" junto do preço.
- Modificar: o `menu.tsx` da loja, com a duração na linha e no `FeaturedCard`.
- Modificar: `src/components/site/cart/cart-sheet.tsx`
  - ao abrir, com loja de serviço, busca `/api/agenda/<id>`;
  - quando `agenda` é verdadeiro, os dias sem nenhum período livre e os períodos `full` ou `closed` ficam desabilitados, com o rótulo "Lotado" ou "Fechado";
  - se o slot escolhido ficar indisponível, ele é limpo;
  - em erro de rede, mantém o comportamento atual e o servidor decide.
- Modificar: `src/components/site/cart/cart-ui.tsx`
  - mostra as respostas abaixo do item;
  - um item com `needsAnswers` mostra "Responder" e reabre a ficha.

- [ ] **Passo 1: teste da rota** em `tests/db/agenda-route.test.ts`, chamando `GET` com um `Request`. Loja com agenda → `days.length === 14`; loja inexistente → 404.
- [ ] **Passo 2:** rodar. Esperado: FALHA.
- [ ] **Passo 3:** implementar.
- [ ] **Passo 4:** os testes passam; `tsc` limpo.
- [ ] **Passo 5:** commit "Serviços por ramo: perguntas, duração e vagas na vitrine e na sacola".

### Tarefa 8: o pedido mostra as respostas

**Arquivos:**
- Modificar: `src/components/painel/order-dialog.tsx`, com as respostas abaixo do item no estilo das opções.
- Modificar: `src/components/painel/order-board.tsx`, com a primeira resposta resumida no cartão.
- Modificar: `src/app/painel/pedidos/[id]/imprimir/page.tsx`, com uma linha `  Modelo do carro: Gol` por resposta.
- Modificar: o rastreio do cliente (`order-tracker.tsx`), com as respostas na lista de itens.

- [ ] **Passo 1:** verificação manual na Tarefa 9. É só exibição de `OrderItem.answers`, que a Tarefa 4 já testa.
- [ ] **Passo 2:** implementar; `tsc` e `eslint` limpos.
- [ ] **Passo 3:** commit "Serviços por ramo: respostas no painel, na impressão e no acompanhamento".

### Tarefa 9: verificação e PR

- [ ] **Passo 1:** `npx tsc --noEmit`, `npx eslint src` (0 erros) e `npx vitest run` (tudo passa).
- [ ] **Passo 2: Playwright no iPhone 13 contra o banco local**, na loja demo de serviço.
  1. Configurar o ramo "Lava-jato", a agenda sábado manhã = 1 e um serviço com "Porte do veículo" e "Modelo do carro".
  2. Como cliente, responder, escolher sábado de manhã e enviar.
  3. Abrir de novo: sábado de manhã aparece "Lotado".
  4. No painel, o pedido mostra as respostas.
  5. Sem erros no console.
  6. Restaurar os dados locais.
- [ ] **Passo 3:** fazer o push do branch e abrir o PR em rascunho com o corpo de sempre; acompanhar o PR e deixar um retorno marcado para 50 minutos.

## Autorrevisão

- Cobertura: ramo (T1, T6), duração (T2, T5, T7), perguntas (T2, T4, T5, T7, T8), agenda (T3, T4, T6, T7), controle e prévia (limites em T2/T3, servidor em T4/T5/T6, prévia em T5).
- Tipos: `ServiceQuestion`, `Answered`, `Agenda`, `SlotCounts` e `DayAvailability` são definidos em T2/T3 e usados com os mesmos nomes em T4–T8.
