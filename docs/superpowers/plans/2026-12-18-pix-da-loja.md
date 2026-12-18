# Pix da loja no pedido — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O cliente paga o pedido por Pix direto para a chave da loja, dentro do app, e a loja confirma o recebimento.

**Architecture:** Lógica pura (BR Code e estado do Pix do pedido) em módulos sem banco; o pedido congela a chave da loja em `Order.pixKey`; duas ações (cliente "Já paguei", loja "Pix recebido") gravam datas; telas leem um `OrderPixView` calculado no servidor e entregue também pelo polling da tela de acompanhamento.

**Tech Stack:** Next.js 16 (App Router, server actions), Prisma 6 / Postgres, zod 4, Vitest, `qrcode`.

**Spec:** `docs/superpowers/specs/2026-12-18-pix-da-loja-design.md`

## Global Constraints

- Sem intermediador, sem taxa; o Vitraa nunca recebe o dinheiro.
- QR só em ACCEPTED, READY ou COMPLETED, e só enquanto `paidAt` é null.
- Valor no QR só quando fechado; senão código sem valor e o texto "Digite o valor combinado com a loja".
- Identificador do Pix: `PED<número do pedido>`; recebedor = nome da loja; cidade = cidade da loja.
- Textos (pt-BR, exatos): "pelo app"; "Você paga aqui no app quando a loja aceitar. O dinheiro vai direto para a loja."; "O código Pix aparece aqui quando a loja aceitar o pedido"; "Pague com Pix"; "Já paguei"; "Você avisou que pagou. A loja confere e confirma."; "Pagamento confirmado pela loja"; "Se você já pagou o Pix, a loja devolve o valor."; "Pix pelo app"; "Cliente avisou que pagou"; "Pix recebido"; "Confirmar Pix recebido"; "Desfazer"; "Chave Pix para receber pelo app".
- Seguir AGENTS.md: ler `node_modules/next/dist/docs/` antes de mexer em rotas/actions.

## Review Focus

1. Loja cancela depois do "Já paguei" → cliente vê o aviso de devolução e nenhum QR; o diálogo de cancelar da loja lembra de devolver (teste em Task 1: estado `CANCELLED`).
2. Entrega com taxa "a combinar" ou item "a partir de"/orçamento → QR sem valor (Task 1).
3. Pedido com total 0 (brinde/prêmio cobre tudo) → sem Pix (Task 1).
4. Outra loja ou link sem token tentando marcar pago/avisar → erro, nada muda (Task 3).
5. Loja apaga ou troca a chave depois do pedido → o pedido continua com a chave congelada (Task 2).

---

### Task 1: Lógica pura do Pix do pedido

**Files:**
- Create: `src/lib/pix-code.ts` (mover `emv`, `crc16`, `ascii`, `buildPixPayload` de `src/lib/payments.ts`)
- Modify: `src/lib/payments.ts` (importar e reexportar `buildPixPayload`)
- Create: `src/lib/order-pix.ts`
- Test: `tests/unit/order-pix.test.ts`

**Interfaces:**
- Produces:
  - `buildPixPayload({ key, amount, txid, merchantName?, city?, info? }: { amount: number | null; ... }): string` — `amount === null` omite o campo 54.
  - `type OrderPixState = "WAITING" | "PAY" | "CLAIMED" | "PAID" | "CANCELLED"`
  - `type OrderPixView = { state: OrderPixState; payload: string | null; amount: number | null; storeName: string }`
  - `orderPixAmount(o: { total: number; mode: string | null; deliveryCharged: number | null; items: { priceType?: string | null }[] }): number | null`
  - `orderPixView(o: { pixKey: string | null; status: OrderStatus; number: number | null; total: number; mode: string | null; deliveryCharged: number | null; items: { priceType?: string | null }[]; pixClaimedAt: Date | string | null; paidAt: Date | string | null; store: { name: string; city: string } }): OrderPixView | null`
  - `storePixKeyInput(raw: string): { ok: true; key: string | null } | { ok: false; error: string }`

- [ ] **Step 1: Testes que falham** — `tests/unit/order-pix.test.ts`:
  - `orderPixView` com `pixKey: null` → `null`.
  - `total: 0` com valor fechado → `null`.
  - status NEW → `{ state: "WAITING", payload: null }`.
  - ACCEPTED, sem `paidAt`/`pixClaimedAt` → `state: "PAY"`, `amount === total`, payload começa com `000201`, contém `br.gov.bcb.pix`, `54` + valor `"25.50"` para `total: 2550`, e `PED12` para `number: 12`; termina com CRC de 4 hex.
  - DELIVERY com `deliveryCharged: null` → `amount: null` e o payload sem valor: `payload.includes("53039865802BR")` (moeda seguida direto do país).
  - item `priceType: "FROM"` → `amount: null`.
  - `pixClaimedAt` definido → `state: "CLAIMED"` com payload; `paidAt` definido → `state: "PAID"`, `payload: null`.
  - CANCELLED com `pixClaimedAt` → `state: "CANCELLED"`, `payload: null`; CANCELLED sem aviso nem pagamento → `null`.
  - `storePixKeyInput("  ")` → `{ ok: true, key: null }`; `"Loja@Ex.com"` → `key: "loja@ex.com"`; `"abc"` → `ok: false`.
  - `buildPixPayload` com `amount: 1000` continua igual ao de antes (comparar com string gerada pelo import antigo via `@/lib/payments`, que reexporta — os dois iguais).
- [ ] **Step 2:** `npx vitest run tests/unit/order-pix.test.ts` → FAIL (módulo não existe).
- [ ] **Step 3:** implementar. `pix-code.ts` sem `server-only` e sem banco. Estado: CANCELLED→(claimed ou paid ? CANCELLED : null); paid→PAID; NEW→WAITING; claimed→CLAIMED; senão PAY. `info`: `Pedido <número>`.
- [ ] **Step 4:** `npx vitest run tests/unit/order-pix.test.ts tests/unit/pix-key.test.ts` → PASS.
- [ ] **Step 5:** commit "Pix do pedido: BR Code e estado (lógica pura)".

### Task 2: Banco e pedido com a chave congelada

**Files:**
- Modify: `prisma/schema.prisma` (`Store.pixKey String?`; `Order.pixKey String?`, `Order.pixClaimedAt DateTime?`, `Order.paidAt DateTime?`)
- Create: `prisma/migrations/20270112000100_order_store_pix/migration.sql`
- Modify: `src/lib/orders.ts` (`priceOrder` seleciona `pixKey` e `city`; `createAppOrder` grava `pixKey: input.payment === "PIX" ? store.pixKey : null`; `trackingSelect` + `boardSelect` ganham `pixKey`, `pixClaimedAt`, `paidAt` e a loja ganha `city`; `getTrackedOrder` devolve `pix: OrderPixView | null` e não devolve `pixKey` cru; `trackingSnapshot` inclui `pix`; `BoardOrder` ganha `pix: OrderPixView | null` com datas como string)
- Test: `tests/db/order-pix.test.ts`

**Interfaces:**
- Consumes: `orderPixView` (Task 1).
- Produces: `TrackedOrder.pix: OrderPixView | null`; snapshot `{ ..., pix }`; `BoardOrder.pix`.

- [ ] **Step 1: Testes que falham** (seguir o padrão de criação de loja/pedido de `tests/db/orders.test.ts`):
  - loja com `pixKey` + pedido PIX → `order.pixKey === store.pixKey`;
  - mesmo pedido com CARD → `null`; loja sem chave + PIX → `null`;
  - depois de criar, apagar a chave da loja → `getTrackedOrder(...).pix` ainda existe (WAITING) e, após `advanceOrder` para ACCEPTED, `state: "PAY"`;
  - `getTrackedOrder` não expõe a propriedade `pixKey`.
- [ ] **Step 2:** `npx vitest run tests/db/order-pix.test.ts` → FAIL.
- [ ] **Step 3:** schema + migração SQL (`ALTER TABLE "Store" ADD COLUMN "pixKey" TEXT;` e `ALTER TABLE "Order" ADD COLUMN "pixKey" TEXT, ADD COLUMN "pixClaimedAt" TIMESTAMP(3), ADD COLUMN "paidAt" TIMESTAMP(3);`), aplicar no banco local com `npx prisma migrate deploy` e `npx prisma generate`; código.
- [ ] **Step 4:** `npx vitest run tests/db/order-pix.test.ts tests/db/orders.test.ts` → PASS; `npx tsc --noEmit` limpo.
- [ ] **Step 5:** commit "Pedido guarda a chave Pix da loja".

### Task 3: "Já paguei" e "Pix recebido"

**Files:**
- Modify: `src/lib/orders.ts` — `claimOrderPix(orderId: string, token: string | null, viewerId: string | null): Promise<{ first: boolean }>`; `setOrderPixPaid(storeId: string, orderId: string, paid: boolean): Promise<void>`
- Modify: `src/lib/push.ts` — `notifyPixClaimed(orderId: string): Promise<void>` (mesmo caminho de `notifyNewOrder`; título "Cliente avisou que pagou", corpo "Pedido #<n>: confira o Pix no app do banco e confirme no Vitraa.")
- Modify: `src/app/(site)/pedido/[id]/actions.ts` — `claimMyPix(orderId: string, token: string | null): Promise<{ ok: boolean; message: string }>` (chama `notifyPixClaimed` em segundo plano só quando `first`)
- Modify: `src/app/painel/pedidos/actions.ts` — `setPixPaidAction(raw: unknown): Promise<Result>` (zod `{ orderId: string, paid: boolean }`, `requireMerchant`, `revalidatePath` como `advanceOrderAction`)
- Test: `tests/db/order-pix.test.ts`

**Regras:** `claimOrderPix` exige acesso (dono ou token, igual a `cancelOrderByCustomer`), pedido com `pixKey`, status ACCEPTED/READY/COMPLETED e `paidAt` null; grava `pixClaimedAt` só se null (`updateMany where pixClaimedAt: null`; `first = count > 0`). Erros: "Pedido não encontrado." / "Este pedido não tem Pix pelo app." / "O Pix aparece depois que a loja aceitar o pedido.". `setOrderPixPaid` filtra por `storeId`, `channel: "APP"`, `pixKey not null`; não mexe em CANCELLED; sem linha afetada → `OrderError("Pedido não encontrado.")`.

- [ ] **Step 1: Testes que falham:** claim em NEW → erro; claim após aceite → `first: true`, segundo → `first: false` e `pixClaimedAt` igual; token errado → erro; `setOrderPixPaid` de outra loja → erro e `paidAt` null; dona → `paidAt` definido, `pix.state === "PAID"`; `paid: false` → volta a `PAY`/`CLAIMED`.
- [ ] **Step 2:** rodar → FAIL. **Step 3:** implementar. **Step 4:** `npx vitest run tests/db/order-pix.test.ts` → PASS.
- [ ] **Step 5:** commit "Pix do pedido: cliente avisa, loja confirma".

### Task 4: Telas

**Files:**
- Modify: `src/app/painel/loja/actions.ts` + `src/components/painel/store-form.tsx` — campo `pixKey` (rótulo "Chave Pix para receber pelo app", ajuda "E-mail, CPF, CNPJ, telefone ou chave aleatória. O dinheiro cai direto na sua conta; o Vitraa não cobra nada."), validado com `storePixKeyInput`, erro no campo.
- Modify: página da loja / contexto da sacola — `store.pixEnabled: boolean` (nunca a chave) e, em `cart-sheet.tsx`, a linha "pelo app" no Pix + a dica do Global Constraints quando Pix estiver escolhido e `pixEnabled`.
- Create: `src/components/site/order-pix-card.tsx` — recebe `pix: OrderPixView`, `orderId`, `token`; gera o QR no aparelho com `await import("qrcode")`; botão copiar; "Já paguei" chama `claimMyPix` e atualiza o snapshot.
- Modify: `src/components/site/order-tracker.tsx` — `Snapshot.pix`; mostra o cartão conforme o estado.
- Modify: `src/components/painel/order-dialog.tsx` (+ cartão em `order-board.tsx`) — selo, "Confirmar Pix recebido"/"Desfazer" via `setPixPaidAction`, aviso de devolução no cancelar quando `pix.state` é CLAIMED/PAID.

- [ ] **Step 1:** teste unitário que falha para o que for lógica nova (ex.: texto/estado do selo do painel se virar função `pixBadge(pix: OrderPixView | null): string | null` em `src/components/painel/order-format.ts`: null→null, PAY→"Pix pelo app", CLAIMED→"Cliente avisou que pagou", PAID→"Pix recebido").
- [ ] **Step 2–4:** implementar; `npx tsc --noEmit`, `npx eslint` nos arquivos tocados, `npx vitest run` inteiro → PASS.
- [ ] **Step 5:** verificar no navegador (dev local, porta 3123): cadastrar chave como lojista, pedir com Pix como cliente, ver aviso antes do aceite, aceitar no painel, ver QR + copia-e-cola, "Já paguei", confirmar no painel, cliente vê "Pagamento confirmado pela loja". Apagar o pedido de teste do banco local depois.
- [ ] **Step 6:** commit "Pix da loja no pedido: telas".
