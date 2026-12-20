# Loja de teste — plano

**Spec:** docs/superpowers/specs/2026-12-20-loja-de-teste-design.md · Execução inline (autonomia de Bruno até o merge).

## Tarefa 1 — campo e filtros
- `prisma/schema.prisma`: `isTest Boolean @default(false)` em Store; migração `20270115000100_test_store`.
- `listingStoreWhere` (lib/city.ts) acrescenta `isTest: false`; sitemap lista só `isTest: false`.
- Fora das contagens: layout do admin, `getPlansBoard`, Cadastrar loja (`liveStores`), readiness, funil, lembrete semanal.
- Teste `tests/db/test-store.test.ts`: loja de teste fora de `getAllStoreCards`, `getActiveCoupons`, `search`; `storeIsVisible` = true.

## Tarefa 2 — criar pelo admin
- `createTestStore()` em `src/app/admin/lojas/actions.ts`: dono = admin logado; reaproveita a loja de teste existente; recusa se o admin já tem loja real; sem vaga; 4 produtos; horário 24 h.
- `inviteMerchant` aceita `testStore=on`: `isTest` e sem `claimPilotSeat`.
- Testes: cria com isTest/sem vaga/produtos; segundo clique devolve a mesma; recusa com loja real; convite de teste sem vaga.

## Tarefa 3 — telas
- Botão "Loja de teste" em /admin/lojas; caixa "Loja de teste" no formulário de cadastro; selo "teste" na lista e no detalhe.
- Página da loja: aviso "Loja de teste" e `robots: noindex`.
- Conferir no navegador (admin, painel, página da loja, início sem a loja).
