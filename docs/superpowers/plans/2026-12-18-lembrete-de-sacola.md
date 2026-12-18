# Lembrete de sacola Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lembrar quem deixou a sacola parada: um cartão no início para todos e, para aparelhos que já permitiram aviso, uma notificação no dia seguinte.

**Architecture:**
- **Regras puras** em `src/lib/cart-reminder-rules.ts`: assinatura da sacola, quando lembrar, texto da notificação e o cartão do início.
- **Servidor** em `src/lib/cart-reminder.ts` (server-only): grava o resumo por aparelho na tabela `CartReminder` e envia na rotina diária `/api/cron/lembrete-sacola`.
- **Navegador:** um componente global manda o resumo ao servidor por uma server action quando a sacola muda. Um cartão client mostra a sacola ativa no início.

**Tech Stack:** Next.js 16 (server actions, route handler de cron), Prisma 6 + Postgres, web-push, React 19 com `useSyncExternalStore` sobre os `LocalStore` da sacola, Vitest (`tests/unit`, `tests/db`).

**Spec:** `docs/superpowers/specs/2026-12-18-lembrete-de-sacola-design.md`

## Global Constraints

- Título da notificação: "Sua sacola ficou esperando".
- Texto da notificação:
  - Normal: "Você deixou {N itens} na sacola da {Loja}. É só continuar de onde parou."
  - Farmácia (categoria `farmacias`): "Você deixou {N itens} na sacola. É só continuar de onde parou."
- Contagem: "1 item", "N itens". N é a soma das quantidades das linhas.
- Janela: a sacola ficou parada entre 12 h e 72 h, no máximo 1 lembrete a cada 7 dias por aparelho, e a mesma sacola nunca é lembrada duas vezes (`cartAt > remindedAt`).
- Faxina: registro sem mudança há 30 dias é apagado na rotina; inscrição recusada com 404/410 é apagada.
- Rotina: `41 13 * * *` (UTC), ou seja, 10h41 em Brasília.
- Ação de gravar: no máximo 30 chamadas a cada 10 minutos por IP. Aceita só endpoint de serviço conhecido (`pushSubscriptionSchema`) e só loja `ACTIVE` sem `deletedAt` quando há itens.
- O servidor não guarda nome de produto, nome, telefone nem conta. O app nunca pede permissão de notificação por causa da sacola.
- Cartão do início:
  - Texto "Sua sacola na **{Loja}** está esperando", com "{N itens}" e o botão "Continuar", que leva a `/loja/{slug}`.
  - O "x" esconde o cartão até a assinatura da sacola mudar.

## Review Focus

1. **Duas rodadas ao mesmo tempo, ou o cron repetido:** o aparelho recebe uma notificação só. A marca `remindedAt` é gravada antes do envio, com um `updateMany` condicional.
2. **Loja suspensa ou apagada depois de a sacola ser montada:** nenhuma notificação.
3. **O serviço de push falha:**
   - 410: o registro some.
   - Erro temporário: `remindedAt` volta ao valor anterior, para o dia seguinte tentar de novo dentro da janela.
4. **Sacola esvaziada depois do pedido** (assinatura "0"): nenhuma notificação.
5. **A mesma sacola depois de 7 dias:** não é lembrada de novo. Só uma sacola que mudou desde o último lembrete volta a contar.

---

### Task 1: Regras puras

**Files:**
- Create: `src/lib/cart-reminder-rules.ts`
- Test: `tests/unit/cart-reminder-rules.test.ts`

**Interfaces:**
- Consumes: `StoredCart` (`src/components/site/cart/cart-storage.ts`). Importar só o tipo, para não puxar o "use client". `PushPayload` (`src/lib/push.ts`): importar só o tipo.
- Produces:
  - `CART_MIN_IDLE_MS = 12h`, `CART_MAX_IDLE_MS = 72h`, `CART_COOLDOWN_MS = 7d`, `CART_PRUNE_MS = 30d`
  - `cartItems(cart: Pick<StoredCart,"lines"> | null): number`: soma das `qty`, limitada a 999.
  - `cartSignature(storeId: string | null, items: number): string`: `"0"` sem itens; com itens, `"<storeId>:<items>"`.
  - `shouldSync(last: string | null, sig: string): boolean`: diferente do último enviado. `last === null && sig === "0"` dá `false`.
  - `reminderDue(r: { items: number; cartAt: Date; remindedAt: Date | null }, now: Date): boolean`
  - `itemsText(n: number): string`
  - `cartReminderPush(c: { items: number; storeName: string; storeSlug: string; discreet: boolean }): PushPayload`: `url: /loja/{slug}`, `tag: "vitraa-cart"`, `quiet: true`, `calm: true`.
  - `waitingCart(cart: StoredCart | null, hiddenSig: string | null): { storeName: string; storeSlug: string; items: number; sig: string } | null`: `null` sem itens, sem slug ou com `sig === hiddenSig`.

- [ ] **Step 1: Write the failing tests** (`tests/unit/cart-reminder-rules.test.ts`). Os casos:
  - `cartItems`: soma 2+1 = 3; null dá 0; o total passa de 999 e fica em 999.
  - `cartSignature("s1", 3)` dá `"s1:3"`; `cartSignature("s1", 0)` e `cartSignature(null, 0)` dão `"0"`.
  - `shouldSync`:
    - `(null, "0")` dá false; `(null, "s1:3")` dá true; `("s1:3", "s1:3")` dá false; `("s1:3", "0")` dá true.
  - `reminderDue`, com `now` fixo:
    - Parada há 11h59: false. Há 12h: true. Há 72h: true. Há 72h01: false.
    - `items: 0`: false.
    - `remindedAt` há 6 dias com `cartAt` depois dele: false.
    - `remindedAt` há 8 dias com `cartAt` depois: true.
    - `remindedAt` há 8 dias e `cartAt` antes dele (a mesma sacola): false.
  - `itemsText(1)` dá "1 item"; `itemsText(3)` dá "3 itens".
  - `cartReminderPush`:
    - Normal: o body é exatamente "Você deixou 3 itens na sacola da Burguer do Zé. É só continuar de onde parou."
    - `discreet`: o body é "Você deixou 1 item na sacola. É só continuar de onde parou." e não contém o nome da loja.
    - O title, a url e a tag são os do contrato.
  - `waitingCart`:
    - A sacola com itens devolve nome, slug, itens e assinatura.
    - `hiddenSig` igual dá null; `hiddenSig` antigo, de outra quantidade, mostra o cartão.
    - Sem `storeSlug`: null.

- [ ] **Step 2: Run** `npx vitest run tests/unit/cart-reminder-rules.test.ts`. Expected: FAIL, porque o módulo não existe.
- [ ] **Step 3: Implement** `src/lib/cart-reminder-rules.ts` com as assinaturas acima, sem React, sem DOM e sem server-only.
- [ ] **Step 4: Run** de novo. Expected: PASS.
- [ ] **Step 5: Commit** "Lembrete de sacola: regras".

### Task 2: Banco, envio e rotina

**Files:**
- Modify: `prisma/schema.prisma`. Criar o model `CartReminder` e adicionar a relação `cartReminders CartReminder[]` em `Store`.
- Create: `prisma/migrations/20270114000100_cart_reminders/migration.sql`
- Modify: `src/lib/push.ts`. Exportar `deliver` como `deliverPush` e exportar o tipo `PushTarget`, sem mudar o comportamento.
- Create: `src/lib/cart-reminder.ts` (server-only)
- Create: `src/app/api/cron/lembrete-sacola/route.ts`, com a mesma autenticação de `lembrete-semanal` e `maxDuration = 120`.
- Modify: `vercel.json`. Adicionar `{ "path": "/api/cron/lembrete-sacola", "schedule": "41 13 * * *" }`.
- Test: `tests/db/cart-reminder.test.ts`, com o mock de `web-push` igual ao de `tests/db/weekly-digest.test.ts`. O mock deve poder responder 410 e falhar com 500 conforme o endpoint.

**Model:**
```prisma
/// Lembrete de sacola esquecida (Web Push). Um por aparelho: só o resumo (loja e quantos itens), nunca os produtos.
model CartReminder {
  id         String    @id @default(cuid())
  endpoint   String    @unique
  p256dh     String
  auth       String
  storeId    String
  items      Int
  cartAt     DateTime  @default(now())
  remindedAt DateTime?
  store Store @relation(fields: [storeId], references: [id], onDelete: Cascade)
  @@index([cartAt])
}
```

**Interfaces:**
- Consumes: Task 1 (`reminderDue`, `cartReminderPush`, as constantes) e `deliverPush(targets: PushTarget[], payload, opts)`, que devolve `{ sent, dead: string[], errors }`.
- Produces:
  - `saveCartReminder(sub: { endpoint: string; p256dh: string; auth: string }, storeId: string | null, items: number, now?: Date): Promise<boolean>`
    - Com itens, exige a loja ativa e faz upsert pelo endpoint, gravando chaves, loja, itens e `cartAt = now`. Devolve `false` se a loja não serve.
    - Com 0 itens, faz `updateMany` pelo endpoint com `items: 0, cartAt: now`. Nada é criado.
  - `sendCartReminders(opts?: { now?: Date; budgetMs?: number; endpoints?: string[] }): Promise<{ sent: number; failed: number; removed: number; pruned: number; remaining: number }>`
    - Faz a faxina de 30 dias e busca os candidatos: `items > 0`, `cartAt` dentro da janela, loja ativa sem `deletedAt`, `remindedAt` nulo ou com mais de 7 dias. Depois filtra com `reminderDue`.
    - Para cada um:
      - Grava a marca com `updateMany({ where: { id, remindedAt: <valor lido> }, data: { remindedAt: now } })` e pula se `count === 0`.
      - Envia com `cartReminderPush`, usando `discreet = category.slug === "farmacias"` e `{ ttl: 12 * 3600, urgency: "normal" }`.
      - Se o aparelho morreu, apaga o registro. Se deu erro, volta `remindedAt` ao valor anterior.
    - `endpoints` restringe a consulta e a faxina, só para os testes.

- [ ] **Step 1: Write the failing DB tests** (`tests/db/cart-reminder.test.ts`):
  - **Gravação:**
    - `saveCartReminder` com itens numa loja ativa cria o registro com `items` e `cartAt`.
    - De novo com outro número de itens: continua um registro só, por endpoint.
    - Com 0 itens: `items` fica 0 e nada é criado para um endpoint novo.
    - Numa loja `PENDING` ou apagada: devolve false e não grava.
  - **Envio:**
    - Sacola parada há 13 h: envia um, com o body da loja e a url `/loja/{slug}`, e marca `remindedAt`.
    - Rodar de novo no mesmo `now`: envia 0, sem repetir.
    - Duas rodadas em paralelo (`Promise.all`): só 1 envio no total.
    - Sacola há 11 h e sacola há 80 h: nenhum envio.
    - `items: 0`: nenhum envio.
    - Loja que passou a `SUSPENDED`, ou outro status não ativo do enum: nenhum envio.
    - Loja de farmácia (categoria `farmacias`, criada no teste se não existir): o body não contém o nome da loja.
  - **Falhas e faxina:**
    - Endpoint que o mock responde com 410: o registro some e `removed` vale 1.
    - Endpoint com 500: `remindedAt` volta a null e `failed` vale 1.
    - Registro com `cartAt` de 31 dias: é apagado (`pruned`).
  - **Repetição:**
    - `remindedAt` há 8 dias com `cartAt` anterior a ele: nenhum envio.
    - `remindedAt` há 8 dias com `cartAt` de 13 h atrás: envia.
- [ ] **Step 2:** Run `npx vitest run tests/db/cart-reminder.test.ts`. Expected: FAIL, porque o módulo e a tabela não existem.
- [ ] **Step 3:** Escrever o model e a migração SQL no formato das anteriores: tabela, índice único de `endpoint`, índice de `cartAt` e chave estrangeira para `Store` com `ON DELETE CASCADE`. Aplicar no banco local com `npx prisma migrate deploy && npx prisma generate`.
- [ ] **Step 4:** Exportar `deliverPush`/`PushTarget` em `push.ts` e implementar `src/lib/cart-reminder.ts`, a rota do cron e o `vercel.json`.
- [ ] **Step 5:** Run os testes do banco e depois `npx vitest run tests/db/weekly-digest.test.ts`, para confirmar que a exportação não mudou o lembrete semanal. Expected: PASS.
- [ ] **Step 6: Commit** "Lembrete de sacola: banco, envio e rotina".

### Task 3: Navegador (sincronização e cartão no início)

**Files:**
- Create: `src/app/(site)/cart-reminder-actions.ts` ("use server")
- Create: `src/components/site/cart/cart-reminder-sync.tsx` ("use client"), montado em `SiteChrome`, ao lado de `AddressAccountSync`.
- Create: `src/components/site/home/cart-waiting-card.tsx` ("use client")
- Modify: `src/app/(site)/(home)/page.tsx`. Pôr `<CartWaitingCard className="rise mt-5 md:mt-7" />` antes do bloco "Pedido em andamento" e do `DeviceLiveOrders`. Vale com e sem login.

**Interfaces:**
- Consumes: Task 1 (`cartItems`, `cartSignature`, `shouldSync`, `waitingCart`, `itemsText`), Task 2 (`saveCartReminder`), `activeCartStore`/`cartStore` e `createLocalStore`.
- Produces:
  - `syncCartReminder(raw: unknown): Promise<{ ok: boolean }>`
    - Valida com zod: `{ sub: pushSubscriptionSchema, storeId: string ≤40 | null, items: int 0..999 }`.
    - Limita a 30 chamadas por 10 min com `rateLimit("cart-reminder:" + ip, 30, 600)`.
    - `items > 0` sem `storeId` é inválido.
  - `CartReminderSync`:
    - Lê a sacola ativa e calcula a assinatura.
    - Quando `shouldSync(último enviado, sig)`, espera 3 s (debounce).
    - Segue só se `Notification.permission === "granted"` e `navigator.serviceWorker` existir, com `getRegistration()` e depois `pushManager.getSubscription()`.
    - Chama a action e guarda a assinatura em `rinoshop:cart-reminder-sig` só quando ela responde ok.
    - Nunca chama `Notification.requestPermission` nem `subscribe`, e não mostra nada.
  - `CartWaitingCard({ className })`:
    - Usa `waitingCart(sacola ativa, oculto)`, onde o oculto fica em `rinoshop:cart-card-hidden`.
    - Mostra o texto do contrato, o `Link` "Continuar" para `/loja/{slug}` e o botão "x" com `aria-label="Esconder lembrete da sacola"`.
    - A section tem `aria-label="Sacola esperando"`. Não renderiza nada no servidor nem sem sacola.

- [ ] **Step 1:** Implementar a action, a sincronização, o cartão e a montagem. Toda a lógica testável já está na Task 1; aqui é só ligação.
- [ ] **Step 2:** Run `npx tsc --noEmit` e `npx eslint` nos arquivos novos e alterados. Expected: limpo.
- [ ] **Step 3: Verificação no navegador**, com o dev server e Playwright no celular:
  - Como visitante, adicionar 2 itens na `burguer-do-ze` e voltar ao início: o cartão mostra "Sua sacola na Burguer do Zé está esperando" e "2 itens".
  - "Continuar" abre a loja com a sacola.
  - O "x" esconde o cartão. Adicionar mais um item faz o cartão voltar.
  - Sem permissão de notificação, nenhuma chamada à action (conferir a rede: nenhum POST da action).
  - Sem erros na página.
  - O service worker só registra em produção, então a sincronização com permissão fica coberta pela verificação da action: chamar `syncCartReminder` por um script com um endpoint `https://fcm.googleapis.com/fcm/send/teste` grava o registro no banco local. Apagar o registro depois.
- [ ] **Step 4:** Run a suíte completa: `npx vitest run`. Expected: tudo passa.
- [ ] **Step 5: Commit** "Lembrete de sacola: cartão no início e sincronização".
