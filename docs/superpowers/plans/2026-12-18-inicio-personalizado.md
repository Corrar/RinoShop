# Início personalizado Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O início mostra o pedido em andamento e "Peça de novo" com os pedidos reais da pessoa; as favoritas viram "Suas favoritas".

**Architecture:** Regras puras em `src/lib/home-personal-rules.ts` (sem banco, importável no navegador). A consulta por pessoa fica em `src/lib/home-personal.ts`, chamada pelo `page.tsx` do início com login. Sem login, o componente cliente `DeviceLiveOrders` lê `myOrdersStore` e consulta `/api/pedido/[id]?t=`. O cartão e a barra de etapas são compartilhados com `/pedidos`.

**Tech Stack:** Next.js 16 (App Router, server components), Prisma 6, React 19, Tailwind v4, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-18-inicio-personalizado-design.md`

## Global Constraints

- Pedido em andamento: canal `APP`, status em `OPEN_ORDER_STATUS` (`NEW`, `ACCEPTED`, `READY`), criado há no máximo 24 horas, no máximo 2.
- Peça de novo: só com login; no máximo 8 lojas, uma por loja (o pedido mais recente); fora: `CANCELLED`, `hiddenAt` preenchido, pedido sem itens legíveis e loja fora de `listingStoreWhere(city)`; vale qualquer canal; considera os últimos 60 pedidos.
- Botão "Pedir de novo" → `/loja/{slug}?pedido={id}` (já existe).
- Favoritas: título "Suas favoritas"; sem as lojas que já estão em Peça de novo.
- Nada pessoal no `memo` público. Sem pedidos, o início fica igual ao de hoje (nenhum bloco vazio, nenhum "carregando").
- Ordem: título e pílulas → pedido em andamento → categorias → Peça de novo → banners patrocinados → resto como hoje.
- Textos em português; nenhuma marca real.

## Review Focus

1. Conta com só pedidos cancelados ou apagados: nenhum Peça de novo (Task 1: `pickReorders`).
2. Loja desativada, de outra cidade ou excluída: não aparece em Peça de novo (Task 2: teste de banco).
3. Encomenda aceita há 2 dias, ou pedido esquecido em "Pronto": não ocupa o topo (Task 1: `liveOrders`).
4. Pedido só pelo WhatsApp: não vira "em andamento", mas entra em Peça de novo (Task 1).
5. Sem login, pedido apagado ou com link inválido no aparelho: nenhum cartão e nenhum erro (Task 3: `recentDeviceOrders` + o componente ignora 404).

---

### Task 1: Regras puras

**Files:**
- Create: `src/lib/home-personal-rules.ts`
- Test: `tests/unit/home-personal-rules.test.ts`

**Interfaces:**
- Produces:
  - `LIVE_WINDOW_MS = 24 * 60 * 60 * 1000`, `MAX_LIVE = 2`, `MAX_REORDERS = 8`
  - `liveOrders<T extends { channel: string; status: string; createdAt: Date }>(orders: readonly T[], now: Date): T[]`, na ordem recebida (a mais recente primeiro)
  - `pickReorders<T extends { storeId: string; status: string; items: readonly unknown[] }>(orders: readonly T[], visibleStoreIds: ReadonlySet<string>): T[]`: a primeira de cada loja, até 8
  - `recentDeviceOrders<T extends { createdAt: number }>(list: readonly T[], now: number): T[]`: últimas 24 h, até 5 (para consultar o status)
  - `orderStepIndex(status: string): number`: NEW→0, ACCEPTED→1, READY→2
  - `orderStepLabels(mode: string | null): string[]`: `["Enviado","Em preparo","A caminho","Entregue"]` para DELIVERY, senão `["Enviado","Em preparo","Pronto","Retirado"]`
  - `itemsSummary(items: readonly { qty: number; name: string }[]): string`: "2× X-Burguer, 1× Coca"

- [ ] **Step 1: Write the failing tests**
  - `liveOrders`: APP NEW de 1 h entra; WHATSAPP NEW fica fora; APP ACCEPTED de 25 h fica fora; APP COMPLETED fica fora; com 3 válidos voltam os 2 primeiros.
  - `pickReorders`: dois pedidos da loja A → só o primeiro; CANCELLED fica fora e o próximo da mesma loja entra; `items: []` fica fora; loja fora de `visibleStoreIds` fica fora; 10 lojas → 8; WHATSAPP COMPLETED entra.
  - `recentDeviceOrders`: 23 h entra, 25 h fica fora, no máximo 5.
  - `orderStepIndex("READY") === 2`; `orderStepLabels("PICKUP")[2] === "Pronto"`; `itemsSummary([{qty:2,name:"X-Burguer"},{qty:1,name:"Coca"}]) === "2× X-Burguer, 1× Coca"`.
- [ ] **Step 2: Run** `npx vitest run tests/unit/home-personal-rules.test.ts`. Expected: FAIL (módulo não existe).
- [ ] **Step 3: Implement** em `src/lib/home-personal-rules.ts`, usando `OPEN_ORDER_STATUS` de `@/lib/constants`.
- [ ] **Step 4: Run** o mesmo comando. Expected: PASS.
- [ ] **Step 5: Commit** "Início personalizado: regras".

### Task 2: Consulta por pessoa

**Files:**
- Create: `src/lib/home-personal.ts`
- Test: `tests/db/home-personal.test.ts` (no padrão de `tests/db/saved-addresses.test.ts`: TAG, `newUser`, `newStore`, apagar tudo no `afterAll`)

**Interfaces:**
- Consumes: `liveOrders` e `pickReorders` da Task 1; `listingStoreWhere(city)` de `@/lib/city`; `storeCardSelectFull` e `toStoreCard` de `@/lib/queries/public`; `readOrderItems` de `@/lib/orders`.
- Produces:
  - `type HomeLiveOrder = { id: string; number: number | null; status: string; mode: string | null; leadTimeDays: number | null; store: { name: string; logoUrl: string | null; brandColor: string | null } }`
  - `type HomeReorder = { orderId: string; items: string; store: StoreCardData }`
  - `getHomePersonal(userId: string, city: ServedCity, now?: Date): Promise<{ live: HomeLiveOrder[]; reorders: HomeReorder[] }>`
  - Uma consulta de pedidos (`userId`, `hiddenAt: null`, `createdAt desc`, `take: 60`) e uma de lojas (`AND: [listingStoreWhere(city), { id: { in } }]`).

- [ ] **Step 1: Write the failing tests**
  - Pedido de outra conta não aparece em `live` nem em `reorders`.
  - Pedido com `hiddenAt` não aparece.
  - Loja com `status: "INACTIVE"` (ou o valor de inativa no schema) não aparece em `reorders`.
  - Loja de outra cidade (`city: "Piacatu"` com a vitrine em Rinópolis) não aparece.
  - Pedido APP NEW de agora aparece em `live` com `store.name`; o mesmo pedido aparece em `reorders` com `items` "1× X".
- [ ] **Step 2: Run** `npx vitest run tests/db/home-personal.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `getHomePersonal`.
- [ ] **Step 4: Run** o mesmo comando. Expected: PASS. Depois `npx tsc --noEmit`, sem erros.
- [ ] **Step 5: Commit** "Início personalizado: consulta".

### Task 3: Telas

**Files:**
- Create: `src/components/site/home/live-order-card.tsx`: `OrderSteps({ status, mode })` e `LiveOrderCard({ storeName, logoUrl, brandColor, number, status, mode, leadTimeDays, href, compact? })`, tirados de `LiveCard` em `/pedidos`. Server-safe, sem "use client".
- Create: `src/components/site/home/reorder-rail.tsx`: `ReorderRail({ items: HomeReorder[] })`, com cartões no `Rail` (logo, nome, `items` truncado, `openWord`, botão "Pedir de novo").
- Create: `src/components/site/home/device-live-orders.tsx`: "use client"; `DeviceLiveOrders()`. Lê `myOrdersStore`, filtra com `recentDeviceOrders`, consulta `/api/pedido/{id}?t=` e mostra até 2 abertos (`OPEN_ORDER_STATUS`) com `LiveOrderCard href={trackingHref(o)}`. 404 ou erro: ignora. Nada abertos: `null`.
- Modify: `src/app/(site)/pedidos/page.tsx` (LiveCard usa `OrderSteps`)
- Modify: `src/app/(site)/(home)/page.tsx`

**Interfaces:**
- Consumes: Tasks 1 e 2.

- [ ] **Step 1:** no início, com login: `getHomePersonal(user.id, city)` no `Promise.all` junto com as favoritas. Pedido em andamento abaixo das pílulas (até 2 `LiveOrderCard compact` com `href=/pedido/{id}`). Sem login: `<DeviceLiveOrders />` no mesmo lugar. Peça de novo (`SectionHeader title="Peça de novo" href="/pedidos"`) entre as categorias e os banners. Favoritas: título "Suas favoritas", sem os `storeId` de `reorders`, e o bloco some se ficar vazio.
- [ ] **Step 2:** `npx tsc --noEmit` e `npx eslint` nos arquivos tocados. Expected: sem erros.
- [ ] **Step 3: Browser check** (Playwright, celular 390×844):
  - Cliente logado com um pedido novo: o cartão "em andamento" aparece no topo e leva a `/pedido/{id}`.
  - Peça de novo mostra a loja, e o botão abre a loja com a sacola montada.
  - Sem login, num aparelho com um pedido: o cartão aparece.
  - Conta sem pedidos (lojista): nenhum bloco novo.
  - Sem erros na página.
- [ ] **Step 4: Run** `npx vitest run`. Expected: tudo passando.
- [ ] **Step 5: Commit** "Início personalizado: telas".
